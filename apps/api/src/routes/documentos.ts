import { ArquivoInvalidoError, TAMANHO_MAXIMO, toCsv, toJson } from '@nota-vision/core';
import type { FastifyInstance } from 'fastify';
import { webhookUrlValida } from '../infra/webhook.js';
import type { DocumentoRegistro, Status } from '../repo/documentos-repo.js';
import { paginaKey } from '../service.js';
import type { AppDeps } from '../app.js';

const STATUS: Status[] = ['processando', 'pronto', 'revisao', 'partial', 'erro'];

/** Visão pública: sem chaves internas de storage. */
export const publico = ({ arquivoKey: _k, ...d }: DocumentoRegistro) => d;

const exportavel = (d: DocumentoRegistro) =>
  d.dados && { id: d.id, status: d.status, documento: d.dados, confianca: d.confianca, issues: d.issues, custoUsd: d.custoUsd };

export async function documentosRoutes(app: FastifyInstance, { service, repo, storage, webhookHostsPermitidos }: AppDeps) {
  app.post<{ Querystring: { aguardar?: string; webhook?: string } }>('/documentos', async (req, reply) => {
    const file = await req.file({ limits: { fileSize: TAMANHO_MAXIMO + 1 } });
    if (!file) return reply.code(400).send({ erro: 'envie o arquivo no campo multipart "arquivo"' });
    const buf = await file.toBuffer().catch(() => undefined);
    if (!buf || file.file.truncated) return reply.code(413).send({ erro: 'arquivo excede o limite de 10 MB' });

    const webhookUrl = req.query.webhook;
    if (webhookUrl && !webhookUrlValida(webhookUrl, webhookHostsPermitidos)) {
      return reply.code(400).send({ erro: 'webhook deve ser uma URL http(s) pública ou de um host liberado' });
    }

    try {
      const reg = await service.receber(buf, { webhookUrl });
      if (req.query.aguardar === 'true') {
        await service.aguardar(reg.id);
        return reply.code(201).send(publico((await repo.obter(reg.id))!));
      }
      return reply.code(202).header('location', `/documentos/${reg.id}`).send(publico(reg));
    } catch (e) {
      if (e instanceof ArquivoInvalidoError) return reply.code(415).send({ erro: e.message });
      throw e;
    }
  });

  app.get<{ Querystring: { status?: Status; limite?: string } }>('/documentos', async (req, reply) => {
    const { status, limite } = req.query;
    if (status && !STATUS.includes(status)) return reply.code(400).send({ erro: `status inválido: ${status}` });
    const docs = await repo.listar({ status, limite: limite ? Math.min(Number(limite) || 100, 500) : undefined });
    return docs.map(publico);
  });

  app.get<{ Params: { id: string } }>('/documentos/:id', async (req, reply) => {
    const d = await repo.obter(req.params.id);
    return d ? publico(d) : reply.code(404).send({ erro: 'documento não encontrado' });
  });

  app.get<{ Params: { id: string } }>('/documentos/:id/arquivo', async (req, reply) => {
    const d = await repo.obter(req.params.id);
    const buf = d && (await storage.get(d.arquivoKey));
    if (!d || !buf) return reply.code(404).send({ erro: 'arquivo não encontrado' });
    return reply.type(d.mimeType).send(buf);
  });

  app.get<{ Params: { id: string; n: string } }>('/documentos/:id/paginas/:n', async (req, reply) => {
    const d = await repo.obter(req.params.id);
    const n = Number(req.params.n);
    const buf = d && Number.isInteger(n) && n >= 1 && n <= d.paginas && (await storage.get(paginaKey(d.id, n)));
    if (!buf) return reply.code(404).send({ erro: 'página não encontrada' });
    return reply.type('image/jpeg').header('cache-control', 'private, max-age=3600').send(buf);
  });

  app.get<{ Params: { id: string; formato: string } }>('/documentos/:id/export.:formato', async (req, reply) => {
    const d = await repo.obter(req.params.id);
    const e = d && exportavel(d);
    if (!e) return reply.code(404).send({ erro: 'documento sem dados extraídos' });
    if (req.params.formato === 'json') return reply.type('application/json').send(toJson(e));
    if (req.params.formato === 'csv')
      return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${d.id}.csv"`).send(toCsv([e]));
    return reply.code(400).send({ erro: 'formato deve ser json ou csv' });
  });

  app.get<{ Querystring: { status?: Status } }>('/export.csv', async (req, reply) => {
    const docs = await repo.listar({ status: req.query.status ?? 'pronto', limite: 10_000 });
    const linhas = docs.flatMap((d) => exportavel(d) || []);
    return reply.type('text/csv; charset=utf-8').header('content-disposition', 'attachment; filename="documentos.csv"').send(toCsv(linhas));
  });

  app.get('/metricas', async () => repo.metricas());
}
