import type { Documento } from '../../schema/documento.js';
import type { Issue } from '../../schema/issue.js';
import { formatBRL, toCents } from '../money.js';

/** Tolerância de arredondamento, em centavos. */
export const TOLERANCIA_CENTAVOS = 1;

export function checkTotais(doc: Pick<Documento, 'itens' | 'subtotal' | 'desconto' | 'total'>): Issue[] {
  const issues: Issue[] = [];
  const subtotal = toCents(doc.subtotal);
  const desconto = toCents(doc.desconto);
  const total = toCents(doc.total);

  doc.itens.forEach((item, i) => {
    const esperado = Math.round(item.quantidade * item.valorUnitario * 100);
    const obtido = toCents(item.valorTotal);
    if (Math.abs(esperado - obtido) > TOLERANCIA_CENTAVOS) {
      issues.push({
        field: `itens[${i}].valorTotal`,
        code: 'ITEM_TOTAL_DIVERGENTE',
        severity: 'error',
        message: `quantidade × unitário = ${formatBRL(esperado)}, mas valorTotal = ${formatBRL(obtido)}`,
      });
    }
  });

  if (doc.itens.length > 0) {
    const soma = doc.itens.reduce((acc, it) => acc + toCents(it.valorTotal), 0);
    if (Math.abs(soma - subtotal) > TOLERANCIA_CENTAVOS) {
      issues.push({
        field: 'subtotal',
        code: 'SOMA_ITENS_DIVERGENTE',
        severity: 'error',
        message: `soma dos itens = ${formatBRL(soma)}, mas subtotal = ${formatBRL(subtotal)}`,
      });
    }
  }

  if (desconto > subtotal) {
    issues.push({
      field: 'desconto',
      code: 'DESCONTO_MAIOR_QUE_SUBTOTAL',
      severity: 'error',
      message: `desconto ${formatBRL(desconto)} maior que subtotal ${formatBRL(subtotal)}`,
    });
  } else if (Math.abs(subtotal - desconto - total) > TOLERANCIA_CENTAVOS) {
    issues.push({
      field: 'total',
      code: 'TOTAL_DIVERGENTE',
      severity: 'error',
      message: `subtotal − desconto = ${formatBRL(subtotal - desconto)}, mas total = ${formatBRL(total)}`,
    });
  }

  return issues;
}
