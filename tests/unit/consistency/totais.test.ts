import { describe, expect, it } from 'vitest';
import { checkTotais } from '../../../packages/core/src/index.js';
import { docValido } from '../../fixtures/documentos.js';

const codes = (d: Parameters<typeof checkTotais>[0]) => checkTotais(d).map((i) => i.code);

describe('checkTotais', () => {
  it('documento consistente não gera issues', () => {
    expect(checkTotais(docValido())).toEqual([]);
  });

  it('soma com centavos que acumulam erro de ponto flutuante (0.1 + 0.2)', () => {
    const d = docValido({
      itens: [
        { descricao: 'A', quantidade: 1, valorUnitario: 0.1, valorTotal: 0.1 },
        { descricao: 'B', quantidade: 1, valorUnitario: 0.2, valorTotal: 0.2 },
      ],
      subtotal: 0.3,
      desconto: 0,
      total: 0.3,
    });
    expect(checkTotais(d)).toEqual([]);
  });

  it('tolera 1 centavo de arredondamento', () => {
    expect(codes(docValido({ subtotal: 44.22, total: 42.22 }))).toEqual([]);
  });

  it('soma dos itens diferente do subtotal', () => {
    const issues = checkTotais(docValido({ subtotal: 45.21, total: 43.21 }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ field: 'subtotal', code: 'SOMA_ITENS_DIVERGENTE', severity: 'error' });
    expect(issues[0]!.message).toContain('44.21');
  });

  it('item com qtd × unitário diferente do total do item', () => {
    const d = docValido();
    d.itens[2] = { ...d.itens[2]!, valorTotal: 13.57 };
    d.subtotal = 45.21;
    d.total = 43.21;
    expect(checkTotais(d)).toEqual([
      expect.objectContaining({ field: 'itens[2].valorTotal', code: 'ITEM_TOTAL_DIVERGENTE' }),
    ]);
  });

  it('o caso do post: tudo certo menos o total', () => {
    expect(checkTotais(docValido({ total: 44.21 }))).toEqual([
      expect.objectContaining({ field: 'total', code: 'TOTAL_DIVERGENTE' }),
    ]);
  });

  it('desconto maior que subtotal', () => {
    expect(codes(docValido({ desconto: 50, total: 0 }))).toEqual(['DESCONTO_MAIOR_QUE_SUBTOTAL']);
  });

  it('recibo sem itens valida apenas subtotal − desconto = total', () => {
    expect(checkTotais({ itens: [], subtotal: 100, desconto: 0, total: 100 })).toEqual([]);
    expect(codes({ itens: [], subtotal: 100, desconto: 0, total: 90 })).toEqual(['TOTAL_DIVERGENTE']);
  });
});
