import type { Documento } from '../schema/documento.js';
import type { Issue } from '../schema/issue.js';

export type Confidence = 'high' | 'medium' | 'low';
export type ConfidenceMap = Record<string, Confidence>;

/** Campos que alguma regra determinística verifica — passar nela os torna `high`. */
function camposVerificados(doc: Documento): string[] {
  const campos = ['emissao', 'subtotal', 'desconto', 'total'];
  doc.itens.forEach((_, i) => campos.push(`itens[${i}].valorTotal`));
  if (doc.emitente.cnpj !== undefined) campos.push('emitente.cnpj');
  if (doc.chaveAcesso !== undefined) campos.push('chaveAcesso');
  return campos;
}

/** Campos presentes que nenhuma regra verifica — sem evidência contra, ficam `medium`. */
function camposNaoVerificados(doc: Documento): string[] {
  const campos = ['tipo', 'emitente.nome'];
  doc.itens.forEach((_, i) =>
    campos.push(`itens[${i}].descricao`, `itens[${i}].quantidade`, `itens[${i}].valorUnitario`),
  );
  if (doc.formaPagamento !== undefined) campos.push('formaPagamento');
  return campos;
}

const rank: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };
const pior = (a: Confidence | undefined, b: Confidence): Confidence => (a && rank[a] < rank[b] ? a : b);

/**
 * issues + incertezas declaradas pelo modelo → confiança por campo.
 * error ou incerto → low; warning → medium; verificado sem problema → high.
 */
export function computeConfidence(doc: Documento, issues: Issue[], camposIncertos: string[] = []): ConfidenceMap {
  const map: ConfidenceMap = {};
  for (const f of camposVerificados(doc)) map[f] = 'high';
  for (const f of camposNaoVerificados(doc)) map[f] = 'medium';
  for (const i of issues) map[i.field] = pior(map[i.field], i.severity === 'error' ? 'low' : 'medium');
  for (const f of camposIncertos) map[f] = 'low';
  return map;
}

export const needsReview = (conf: ConfidenceMap): boolean => Object.values(conf).includes('low');
