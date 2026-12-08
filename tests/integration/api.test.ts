import { MemoryStorage, RecordedVisionClient, type RespostaLlm } from '../../packages/core/src/index.js';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../apps/api/src/app.js';
import { criarWebhookSender, webhookUrlValida, type WebhookPayload } from '../../apps/api/src/infra/webhook.js';
import { campoGenerico, MemoryDocumentosRepo } from '../../apps/api/src/repo/documentos-repo.js';
import { DocumentosService } from '../../apps/api/src/service.js';
import { gravacao } from '../fixtures/llm/index.js';

let relogio = new Date('2024-10-01T12:00:00Z');

async function montar(respostas: RespostaLlm[]) {
  const repo = new MemoryDocumentosRepo();
  const storage = new MemoryStorage();
  const webhooks: [string, WebhookPayload][] = [];
  const service = new DocumentosService({
    repo,
    storage,
    llm: new RecordedVisionClient(respostas),
    webhook: async (url, p) => void webhooks.push([url, p]),
    retencaoDias: 30,
    agora: () => relogio,
  });
  const app = await buildApp({ service, repo, storage });
  return { app, repo, storage, service, webhooks };
}

const foto = () => sharp({ create: { width: 300, height: 800, channels: 3, background: '#f4f4f4' } }).jpeg().toBuffer();

function multipart(buf: Buffer, nome = 'cupom.jpg') {
  const boundary = '----nv' + Math.random().toString(16).slice(2);
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="arquivo"; filename="${nome}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    buf,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function enviar(app: FastifyInstance, buf: Buffer, query = '?aguardar=true') {
  return app.inject({ method: 'POST', url: `/documentos${query}`, ...multipart(buf) });
}

afterEach(() => {
  relogio = new Date('2024-10-01T12:00:00Z');
});

describe('API', () => {
  it('health', async () => {
    const { app } = await montar([]);
    expect((await app.inject('/health')).json()).toEqual({ ok: true });
  });

  it('upload síncrono de cupom consistente → 201 pronto, sem chave interna, páginas servidas', async () => {
    const { app } = await montar([gravacao('cupom-ok')]);
    const res = await enviar(app, await foto());
    expect(res.statusCode).toBe(201);
    const d = res.json();
    expect(d).toMatchObject({ status: 'pronto', paginas: 1, mimeType: 'image/jpeg' });
    expect(d.custoUsd).toBeGreaterThan(0);
    expect(d).not.toHaveProperty('arquivoKey');

    expect((await app.inject(`/documentos/${d.id}`)).json().dados.total).toBe(42.21);
    const pag = await app.inject(`/documentos/${d.id}/paginas/1`);
    expect(pag.statusCode).toBe(200);
    expect(pag.headers['content-type']).toBe('image/jpeg');
    expect((await app.inject(`/documentos/${d.id}/paginas/2`)).statusCode).toBe(404);
    expect((await app.inject(`/documentos/${d.id}/arquivo`)).headers['content-type']).toBe('image/jpeg');
  });

  it('upload assíncrono → 202 processando com Location', async () => {
    const { app, service } = await montar([gravacao('cupom-ok')]);
    const res = await enviar(app, await foto(), '');
    expect(res.statusCode).toBe(202);
    expect(res.json().status).toBe('processando');
    expect(res.headers.location).toBe(`/documentos/${res.json().id}`);
    await service.aguardar(res.json().id);
    expect((await app.inject(res.headers.location as string)).json().status).toBe('pronto');
  });

  it('rejeita formato não suportado (415), sem arquivo (400), webhook inválido (400)', async () => {
    const { app } = await montar([]);
    expect((await enviar(app, Buffer.from('GIF89a'))).statusCode).toBe(415);
    expect((await app.inject({ method: 'POST', url: '/documentos', headers: { 'content-type': 'multipart/form-data; boundary=x' }, payload: '--x--\r\n' })).statusCode).toBe(400);
    expect((await enviar(app, await foto(), '?webhook=file:///etc/passwd')).statusCode).toBe(400);
  });

  it('rejeita arquivo acima de 10 MB (413)', async () => {
    const { app } = await montar([]);
    const res = await enviar(app, Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(10 * 1024 * 1024 + 10)]));
    expect(res.statusCode).toBe(413);
  });

  it('fluxo de revisão: total divergente → fila → correção registrada → pronto → webhook', async () => {
    const { app, webhooks } = await montar([gravacao('cupom-total-errado')]);
    const d = (await enviar(app, await foto(), '?aguardar=true&webhook=https://exemplo.test/hook')).json();
    expect(d.status).toBe('revisao');
    expect(d.confianca.total).toBe('low');
    expect(webhooks).toEqual([['https://exemplo.test/hook', expect.objectContaining({ evento: 'documento.processado', precisaRevisao: true })]]);

    const fila = (await app.inject('/revisao')).json();
    expect(fila.map((x: { id: string }) => x.id)).toEqual([d.id]);

    const corrigido = { ...d.dados, total: 42.21 };
    const rev = await app.inject({ method: 'PUT', url: `/revisao/${d.id}`, payload: { documento: corrigido } });
    expect(rev.statusCode).toBe(200);
    expect(rev.json()).toMatchObject({ status: 'pronto', issues: [], confianca: { total: 'high' } });
    expect(rev.json().correcoes).toEqual([expect.objectContaining({ campo: 'total', valorModelo: 47.21, valorCorreto: 42.21 })]);
    expect(webhooks[1]![1]).toMatchObject({ evento: 'documento.revisado', status: 'pronto' });

    // re-revisar sem mudanças não duplica correções
    const rev2 = await app.inject({ method: 'PUT', url: `/revisao/${d.id}`, payload: { documento: corrigido } });
    expect(rev2.json().correcoes).toHaveLength(1);

    expect((await app.inject('/revisao')).json()).toEqual([]);
    const m = (await app.inject('/metricas')).json();
    expect(m).toMatchObject({ documentos: 1, taxaRevisao: 1, correcoesPorCampo: { total: 1 } });
  });

  it('revisão: 422 com caminhos, 404, 409 sem extração', async () => {
    const { app } = await montar([gravacao('schema-invalido'), gravacao('schema-invalido')]);
    const bad = await app.inject({ method: 'PUT', url: '/revisao/x', payload: { documento: { tipo: 'cupom' } } });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().detalhes).toEqual(expect.arrayContaining([expect.stringMatching(/^total: /)]));

    const { camposIncertos: _c, ...doc } = (gravacao('cupom-ok') as { input: Record<string, unknown> }).input;
    expect((await app.inject({ method: 'PUT', url: '/revisao/nao-existe', payload: { documento: doc } })).statusCode).toBe(404);

    const partial = (await enviar(app, await foto())).json();
    expect(partial).toMatchObject({ status: 'partial', falhaEm: 'extract' });
    expect((await app.inject({ method: 'PUT', url: `/revisao/${partial.id}`, payload: { documento: doc } })).statusCode).toBe(409);
  });

  it('listagem com filtro, 404s e exportação JSON/CSV', async () => {
    const { app } = await montar([gravacao('cupom-ok'), gravacao('cupom-total-errado')]);
    const a = (await enviar(app, await foto())).json();
    await enviar(app, await foto());

    expect((await app.inject('/documentos')).json()).toHaveLength(2);
    expect((await app.inject('/documentos?status=pronto')).json().map((d: { id: string }) => d.id)).toEqual([a.id]);
    expect((await app.inject('/documentos?status=xyz')).statusCode).toBe(400);
    expect((await app.inject('/documentos?limite=1')).json()).toHaveLength(1);
    expect((await app.inject('/documentos/nope')).statusCode).toBe(404);
    expect((await app.inject('/documentos/nope/arquivo')).statusCode).toBe(404);

    const json = await app.inject(`/documentos/${a.id}/export.json`);
    expect(json.json()).toMatchObject({ id: a.id, total: 42.21 });
    const csv = await app.inject(`/documentos/${a.id}/export.csv`);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.trimEnd().split('\r\n')).toHaveLength(4);
    expect((await app.inject(`/documentos/${a.id}/export.xml`)).statusCode).toBe(400);
    expect((await app.inject('/documentos/nope/export.json')).statusCode).toBe(404);

    const todos = await app.inject('/export.csv');
    expect(todos.body.trimEnd().split('\r\n')).toHaveLength(4); // só o pronto
  });

  it('retenção: expurga arquivo, páginas e registro vencidos', async () => {
    const { app, storage, service, repo } = await montar([gravacao('cupom-ok')]);
    const d = (await enviar(app, await foto())).json();
    expect(storage.size).toBe(2);
    expect(await service.expurgar()).toBe(0);
    relogio = new Date('2024-11-15T12:00:00Z');
    expect(await service.expurgar()).toBe(1);
    expect(storage.size).toBe(0);
    expect(await repo.obter(d.id)).toBeUndefined();
  });
});

describe('webhook sender', () => {
  const payload: WebhookPayload = { evento: 'documento.processado', id: '1', status: 'pronto', custoUsd: 0, precisaRevisao: false };

  it('tenta de novo em 5xx/erro de rede e para no sucesso', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    await criarWebhookSender({ fetchFn, baseMs: 1, log: () => {} })('https://x.test', payload);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetchFn.mock.calls[0]![1].body)).toEqual(payload);
  });

  it('4xx não é repetido; esgotar tentativas só registra', async () => {
    const log = vi.fn();
    const f4 = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    await criarWebhookSender({ fetchFn: f4, baseMs: 1, log })('https://x.test', payload);
    expect(f4).toHaveBeenCalledTimes(1);
    const f5 = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
    await criarWebhookSender({ fetchFn: f5, baseMs: 1, tentativas: 2, log })('https://x.test', payload);
    expect(f5).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('valida URL', () => {
    expect(webhookUrlValida('https://a.b/c')).toBe(true);
    expect(webhookUrlValida('ftp://a')).toBe(false);
    expect(webhookUrlValida('não é url')).toBe(false);
  });

  it('campoGenerico agrega itens', () => {
    expect(campoGenerico('itens[12].valorTotal')).toBe('itens[].valorTotal');
  });
});
