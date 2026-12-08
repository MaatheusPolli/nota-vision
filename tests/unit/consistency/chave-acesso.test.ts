import { describe, expect, it } from 'vitest';
import { checkChaveAcesso, dvChaveAcesso } from '../../../packages/core/src/index.js';
import { montarChave } from '../../fixtures/documentos.js';

const codes = (...a: Parameters<typeof checkChaveAcesso>) => checkChaveAcesso(...a).map((i) => i.code);

describe('chave de acesso', () => {
  it('DV módulo 11 (cálculo manual)', () => {
    // 43 zeros + "1" no fim: soma = 1×2 = 2 → resto 2 → DV 9
    expect(dvChaveAcesso('0'.repeat(42) + '1')).toBe(9);
    // resto < 2 → DV 0
    expect(dvChaveAcesso('0'.repeat(43))).toBe(0);
  });

  it('chave válida e coerente não gera issues', () => {
    expect(checkChaveAcesso(montarChave(), { cnpj: '11.222.333/0001-81', emissao: '2024-09-15T10:00:00Z' })).toEqual([]);
  });

  it('ausente não gera issue', () => {
    expect(checkChaveAcesso(undefined)).toEqual([]);
  });

  it('DV errado', () => {
    const c = montarChave();
    const errada = c.slice(0, 43) + ((Number(c[43]) + 1) % 10);
    expect(codes(errada)).toEqual(['CHAVE_DV_INVALIDO']);
  });

  it('formato inválido', () => {
    expect(codes('123')).toEqual(['CHAVE_FORMATO']);
    expect(codes(montarChave().slice(0, 43) + 'X')).toEqual(['CHAVE_FORMATO']);
  });

  it('mês inválido no AAMM', () => {
    expect(codes(montarChave(undefined, '2413'))).toEqual(['CHAVE_AAMM_INVALIDO']);
  });

  it('CNPJ divergente do emitente é warning', () => {
    expect(checkChaveAcesso(montarChave(), { cnpj: '12.ABC.345/01DE-35' })).toEqual([
      expect.objectContaining({ code: 'CHAVE_CNPJ_DIVERGENTE', severity: 'warning' }),
    ]);
  });

  it('AAMM divergente da emissão é warning; emissão inválida é ignorada aqui', () => {
    expect(codes(montarChave(), { emissao: '2024-08-15' })).toEqual(['CHAVE_DATA_DIVERGENTE']);
    expect(codes(montarChave(), { emissao: 'lixo' })).toEqual([]);
  });
});
