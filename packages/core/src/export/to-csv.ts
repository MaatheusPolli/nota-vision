import type { DocumentoExportavel } from './to-json.js';

export const CSV_COLUNAS = [
  'documento_id', 'status', 'tipo', 'emitente_nome', 'emitente_cnpj', 'emissao', 'chave_acesso',
  'forma_pagamento', 'subtotal', 'desconto', 'total',
  'item_n', 'item_descricao', 'item_quantidade', 'item_valor_unitario', 'item_valor_total',
] as const;

/** RFC 4180: aspas quando há separador, aspas ou quebra de linha. */
function celula(v: unknown): string {
  if (v === undefined || v === null) return '';
  const s = typeof v === 'number' ? String(v) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Uma linha por item (cabeçalho repetido); documento sem itens gera uma linha com as colunas de item vazias. */
export function toCsv(docs: DocumentoExportavel[]): string {
  const linhas: string[] = [CSV_COLUNAS.join(',')];
  for (const { id, status, documento: d } of docs) {
    const cab = [id, status, d.tipo, d.emitente.nome, d.emitente.cnpj, d.emissao, d.chaveAcesso, d.formaPagamento, d.subtotal, d.desconto, d.total];
    const itens = d.itens.length ? d.itens : [undefined];
    itens.forEach((it, i) => {
      const colsItem = it ? [i + 1, it.descricao, it.quantidade, it.valorUnitario, it.valorTotal] : ['', '', '', '', ''];
      linhas.push([...cab, ...colsItem].map(celula).join(','));
    });
  }
  return linhas.join('\r\n') + '\r\n';
}
