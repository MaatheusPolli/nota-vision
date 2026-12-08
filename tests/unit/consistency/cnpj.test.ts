import { describe, expect, it } from 'vitest';
import { checkCnpj, isValidCnpj, normalizeCnpj } from '../../../packages/core/src/index.js';

describe('CNPJ', () => {
  it.each(['11.222.333/0001-81', '11222333000181', ' 11.222.333/0001-81 ', '00.000.007/0001-03' /* 1º DV = 0 */])('válido: %s', (c) => {
    expect(isValidCnpj(c)).toBe(true);
  });

  it('aceita CNPJ alfanumérico (exemplo oficial da RFB)', () => {
    expect(isValidCnpj('12.ABC.345/01DE-35')).toBe(true);
    expect(isValidCnpj('12abc34501de35')).toBe(true);
  });

  it.each([
    ['DV errado', '11.222.333/0001-82'],
    ['segundo DV errado', '11.222.333/0001-80'],
    ['dígitos repetidos', '00.000.000/0000-00'],
    ['curto', '1122233300018'],
    ['DV com letra', '11222333000A81'.slice(0, 12) + 'A1'],
    ['vazio', ''],
  ])('inválido: %s', (_, c) => {
    expect(isValidCnpj(c)).toBe(false);
  });

  it('normaliza máscara', () => {
    expect(normalizeCnpj('12.abc.345/01de-35')).toBe('12ABC34501DE35');
  });

  it('checkCnpj: ausente não gera issue; inválido gera error', () => {
    expect(checkCnpj(undefined)).toEqual([]);
    expect(checkCnpj('11.222.333/0001-81')).toEqual([]);
    expect(checkCnpj('11.222.333/0001-82')).toEqual([
      expect.objectContaining({ field: 'emitente.cnpj', code: 'CNPJ_INVALIDO', severity: 'error' }),
    ]);
  });
});
