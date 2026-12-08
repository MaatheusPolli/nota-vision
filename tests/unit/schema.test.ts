import { describe, expect, it } from 'vitest';
import { formatPath, parseExtracao } from '../../packages/core/src/index.js';
import { docValido } from '../fixtures/documentos.js';

describe('parseExtracao', () => {
  it('aceita resposta válida e aplica defaults', () => {
    const { desconto: _d, ...semDesconto } = docValido();
    const r = parseExtracao(semDesconto);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.desconto).toBe(0);
      expect(r.data.camposIncertos).toEqual([]);
    }
  });

  it('campo faltando gera mensagem com o caminho', () => {
    const { total: _t, ...semTotal } = docValido();
    const r = parseExtracao(semTotal);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual([expect.stringMatching(/^total: /)]);
  });

  it('tipo errado em item aninhado', () => {
    const d = docValido();
    const raw = { ...d, itens: [{ ...d.itens[0], quantidade: '1' }] };
    const r = parseExtracao(raw);
    expect(!r.ok && r.errors[0]).toMatch(/^itens\[0\]\.quantidade: /);
  });

  it('campo extra é rejeitado', () => {
    const r = parseExtracao({ ...docValido(), observacao: 'x' });
    expect(!r.ok && r.errors[0]).toMatch(/observacao/);
  });

  it('chave de acesso com tamanho errado', () => {
    const r = parseExtracao(docValido({ chaveAcesso: '123' }));
    expect(!r.ok && r.errors[0]).toBe('chaveAcesso: chave de acesso deve ter 44 dígitos');
  });

  it('formatPath', () => {
    expect(formatPath([])).toBe('(raiz)');
    expect(formatPath(['emitente', 'cnpj'])).toBe('emitente.cnpj');
    expect(formatPath(['itens', 2, 'valorTotal'])).toBe('itens[2].valorTotal');
  });
});
