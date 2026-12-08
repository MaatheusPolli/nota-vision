import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { processDocument, RecordedVisionClient, type LlmVisionClient } from '../../packages/core/src/index.js';
import { gerarPdf } from '../fixtures/gerar-pdf.js';
import { gravacao } from '../fixtures/llm/index.js';

const agora = () => new Date('2024-10-01T12:00:00Z');
const foto = () =>
  sharp({ create: { width: 300, height: 800, channels: 3, background: '#f4f4f4' } }).jpeg().toBuffer();

describe('pipeline (LLM gravado, sem chamada real)', () => {
  it('cupom consistente → pronto, sem revisão', async () => {
    const r = await processDocument(await foto(), { llm: new RecordedVisionClient([gravacao('cupom-ok')]), agora });
    expect(r.status).toBe('pronto');
    expect(r.issues).toEqual([]);
    expect(r.confianca.total).toBe('high');
    expect(r.documento).not.toHaveProperty('camposIncertos');
    expect(r.paginas).toHaveLength(1);
    expect(r.custoUsd).toBeGreaterThan(0);
    expect(r.duracaoMs).toBeGreaterThanOrEqual(0);
  });

  it('"o LLM extraiu tudo certo — menos o total" → revisão com total low', async () => {
    const r = await processDocument(await foto(), { llm: new RecordedVisionClient([gravacao('cupom-total-errado')]), agora });
    expect(r.status).toBe('revisao');
    expect(r.issues).toEqual([expect.objectContaining({ field: 'total', code: 'TOTAL_DIVERGENTE' })]);
    expect(r.confianca.total).toBe('low');
    expect(r.confianca.subtotal).toBe('high');
  });

  it('PDF de 2 páginas manda 2 imagens ao modelo', async () => {
    const llm = new RecordedVisionClient([gravacao('cupom-ok')]);
    const r = await processDocument(gerarPdf(2), { llm, agora });
    expect(r.paginas).toHaveLength(2);
    expect(llm.chamadas[0]!.turnos[0]).toMatchObject({ imagens: [expect.anything(), expect.anything()] });
  });

  it('arquivo inválido → erro no pré-processamento, LLM não é chamado', async () => {
    const llm = new RecordedVisionClient([]);
    const r = await processDocument(Buffer.from('GIF89a'), { llm, agora });
    expect(r).toMatchObject({ status: 'erro', falhaEm: 'preprocess' });
    expect(llm.chamadas).toHaveLength(0);
  });

  it('extração falha → partial, mantém páginas e custo gasto', async () => {
    const llm = new RecordedVisionClient([gravacao('schema-invalido'), gravacao('schema-invalido')]);
    const r = await processDocument(await foto(), { llm, agora });
    expect(r).toMatchObject({ status: 'partial', falhaEm: 'extract' });
    expect(r.paginas).toHaveLength(1);
    expect(r.custoUsd).toBeGreaterThan(0);
  });

  it('erro inesperado do cliente (rede) → partial sem custo', async () => {
    const llm: LlmVisionClient = { chamar: async () => Promise.reject(new Error('ECONNRESET')) };
    const r = await processDocument(await foto(), { llm, agora });
    expect(r).toMatchObject({ status: 'partial', falhaEm: 'extract', erro: 'ECONNRESET', custoUsd: 0 });
  });

  it('falha na validação → partial com documento preservado', async () => {
    // Documento válido no Zod não quebra as regras; forçamos a falha com um relógio que lança.
    const r = await processDocument(await foto(), {
      llm: new RecordedVisionClient([gravacao('cupom-ok')]),
      agora: () => {
        throw new Error('relógio indisponível');
      },
    });
    expect(r).toMatchObject({ status: 'partial', falhaEm: 'validate' });
    expect(r.documento?.total).toBe(42.21);
  });

  it('usa relógio real por padrão', async () => {
    const r = await processDocument(await foto(), { llm: new RecordedVisionClient([gravacao('cupom-ok')]) });
    expect(r.issues.map((i) => i.code)).not.toContain('DATA_FUTURA');
  });
});
