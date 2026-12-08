import { describe, expect, it } from 'vitest';
import { CSV_COLUNAS, diffCorrecoes, MemoryStorage, toCsv, toJson } from '../../packages/core/src/index.js';
import { docValido } from '../fixtures/documentos.js';

describe('exportação', () => {
  it('JSON inclui documento e metadados', () => {
    const j = JSON.parse(toJson({ id: 'a', status: 'pronto', documento: docValido(), custoUsd: 0.01 }));
    expect(j).toMatchObject({ id: 'a', status: 'pronto', total: 42.21, _meta: { custoUsd: 0.01, issues: [], confianca: {} } });
  });

  it('CSV: uma linha por item, escapando vírgulas e aspas', () => {
    const d = docValido({ emitente: { nome: 'Padaria "Pão, Bom"' } });
    const linhas = toCsv([{ id: 'a', status: 'pronto', documento: d }]).trimEnd().split('\r\n');
    expect(linhas[0]).toBe(CSV_COLUNAS.join(','));
    expect(linhas).toHaveLength(4);
    expect(linhas[1]).toContain('"Padaria ""Pão, Bom"""');
    expect(linhas[2]).toContain(',2,BANANA KG,0.535,6.99,3.74');
  });

  it('CSV: documento sem itens vira uma linha', () => {
    const csv = toCsv([{ id: 'r', status: 'pronto', documento: docValido({ tipo: 'recibo', itens: [], subtotal: 10, total: 10, desconto: 0 }) }]);
    expect(csv.trimEnd().split('\r\n')).toHaveLength(2);
    expect(csv).toMatch(/,10,0,10,,,,,\r\n$/);
  });
});

describe('diffCorrecoes', () => {
  it('lista só os campos alterados, com caminhos iguais aos da confiança', () => {
    const modelo = docValido({ total: 47.21 });
    const corrigido = docValido();
    corrigido.itens[1] = { ...corrigido.itens[1]!, descricao: 'BANANA PRATA KG' };
    expect(diffCorrecoes(modelo, corrigido)).toEqual([
      { campo: 'itens[1].descricao', valorModelo: 'BANANA KG', valorCorreto: 'BANANA PRATA KG' },
      { campo: 'total', valorModelo: 47.21, valorCorreto: 42.21 },
    ]);
  });

  it('campo adicionado/removido e lista vazia', () => {
    const modelo = docValido({ formaPagamento: undefined, itens: [] });
    const corrigido = docValido({ formaPagamento: 'PIX', itens: [] });
    delete (modelo as Partial<typeof modelo>).formaPagamento;
    expect(diffCorrecoes(modelo, corrigido)).toEqual([{ campo: 'formaPagamento', valorModelo: null, valorCorreto: 'PIX' }]);
    expect(diffCorrecoes(docValido(), docValido())).toEqual([]);
  });
});

describe('MemoryStorage', () => {
  it('put/get/delete', async () => {
    const s = new MemoryStorage();
    await s.put('k', Buffer.from('x'), 'text/plain');
    expect((await s.get('k'))?.toString()).toBe('x');
    expect(s.size).toBe(1);
    await s.delete('k');
    expect(await s.get('k')).toBeUndefined();
  });
});
