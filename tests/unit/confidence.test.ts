import { describe, expect, it } from 'vitest';
import { checkConsistency, computeConfidence, needsReview } from '../../packages/core/src/index.js';
import { AGORA, docValido } from '../fixtures/documentos.js';

describe('computeConfidence', () => {
  it('documento sem issues: verificados high, demais medium, sem revisão', () => {
    const doc = docValido();
    const conf = computeConfidence(doc, checkConsistency(doc, AGORA));
    expect(conf.total).toBe('high');
    expect(conf['emitente.cnpj']).toBe('high');
    expect(conf.chaveAcesso).toBe('high');
    expect(conf['itens[1].valorTotal']).toBe('high');
    expect(conf['emitente.nome']).toBe('medium');
    expect(conf['itens[0].descricao']).toBe('medium');
    expect(conf.formaPagamento).toBe('medium');
    expect(needsReview(conf)).toBe(false);
  });

  it('campos opcionais ausentes não aparecem', () => {
    const doc = docValido({ emitente: { nome: 'X' }, chaveAcesso: undefined, formaPagamento: undefined });
    const conf = computeConfidence(doc, []);
    expect(conf).not.toHaveProperty('emitente.cnpj');
    expect(conf).not.toHaveProperty('chaveAcesso');
    expect(conf).not.toHaveProperty('formaPagamento');
  });

  it('issue error → low e entra na fila de revisão', () => {
    const doc = docValido({ total: 44.21 });
    const conf = computeConfidence(doc, checkConsistency(doc, AGORA));
    expect(conf.total).toBe('low');
    expect(conf.subtotal).toBe('high');
    expect(needsReview(conf)).toBe(true);
  });

  it('issue warning → medium, sem revisão', () => {
    const doc = docValido({ emissao: '2024-08-15T10:00:00Z' });
    const conf = computeConfidence(doc, checkConsistency(doc, AGORA));
    expect(conf.chaveAcesso).toBe('medium');
    expect(needsReview(conf)).toBe(false);
  });

  it('warning não melhora um campo já low', () => {
    const doc = docValido();
    const conf = computeConfidence(doc, [
      { field: 'total', code: 'A', severity: 'error', message: '' },
      { field: 'total', code: 'B', severity: 'warning', message: '' },
    ]);
    expect(conf.total).toBe('low');
  });

  it('campo marcado incerto pelo modelo → low mesmo sem issue', () => {
    const doc = docValido();
    const conf = computeConfidence(doc, [], ['emitente.nome', 'itens[0].quantidade']);
    expect(conf['emitente.nome']).toBe('low');
    expect(conf['itens[0].quantidade']).toBe('low');
    expect(needsReview(conf)).toBe(true);
  });
});
