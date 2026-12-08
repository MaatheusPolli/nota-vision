import type { Documento } from '../../packages/core/src/index.js';
import { dvChaveAcesso } from '../../packages/core/src/index.js';

export const CNPJ_VALIDO = '11.222.333/0001-81';

/** Monta uma chave de acesso válida (DV calculado) para o CNPJ e AAMM dados. */
export function montarChave(cnpj = '11222333000181', aamm = '2409'): string {
  const base = `35${aamm}${cnpj}65001000001234100001234`;
  return base + dvChaveAcesso(base);
}

export function docValido(over: Partial<Documento> = {}): Documento {
  return {
    tipo: 'cupom',
    emitente: { nome: 'Mercado Exemplo LTDA', cnpj: CNPJ_VALIDO },
    emissao: '2024-09-15T14:32:00-03:00',
    itens: [
      { descricao: 'ARROZ 5KG', quantidade: 1, valorUnitario: 27.9, valorTotal: 27.9 },
      { descricao: 'BANANA KG', quantidade: 0.535, valorUnitario: 6.99, valorTotal: 3.74 },
      { descricao: 'LEITE 1L', quantidade: 3, valorUnitario: 4.19, valorTotal: 12.57 },
    ],
    subtotal: 44.21,
    desconto: 2.0,
    total: 42.21,
    formaPagamento: 'PIX',
    chaveAcesso: montarChave(),
    ...over,
  };
}

export const AGORA = new Date('2024-10-01T12:00:00Z');
