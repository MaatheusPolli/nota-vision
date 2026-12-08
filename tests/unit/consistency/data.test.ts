import { describe, expect, it } from 'vitest';
import { checkData, parseEmissao } from '../../../packages/core/src/index.js';
import { AGORA } from '../../fixtures/documentos.js';

const code = (s: string) => checkData(s, AGORA)[0]?.code;

describe('checkData', () => {
  it.each(['2024-09-15', '2024-09-15T14:32', '2024-09-15T14:32:00-03:00', '2024-09-15T14:32:00.000Z'])(
    'aceita %s',
    (s) => expect(checkData(s, AGORA)).toEqual([]),
  );

  it('data futura é error', () => {
    expect(code('2024-10-02T12:00:00Z')).toBe('DATA_FUTURA');
  });

  it('tolera 10 minutos de relógio adiantado', () => {
    expect(code('2024-10-01T12:05:00Z')).toBeUndefined();
  });

  it.each(['15/09/2024', '2024-13-01', '2024-02-30', 'ontem', ''])('inválida: "%s"', (s) => {
    expect(code(s)).toBe('DATA_INVALIDA');
    expect(parseEmissao(s)).toBeUndefined();
  });

  it('29/02 em ano bissexto é válido', () => {
    expect(parseEmissao('2024-02-29')).toBeInstanceOf(Date);
  });

  it('mais de 5 anos é warning', () => {
    expect(checkData('2018-01-01', AGORA)).toEqual([
      expect.objectContaining({ code: 'DATA_ANTIGA', severity: 'warning' }),
    ]);
  });

  it('usa a data atual por padrão', () => {
    expect(checkData('2999-01-01')[0]?.code).toBe('DATA_FUTURA');
  });
});
