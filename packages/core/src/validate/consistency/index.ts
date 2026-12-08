import type { Documento } from '../../schema/documento.js';
import type { Issue } from '../../schema/issue.js';
import { checkChaveAcesso } from './chave-acesso.js';
import { checkCnpj } from './cnpj.js';
import { checkData } from './data.js';
import { checkTotais } from './totais.js';

export function checkConsistency(doc: Documento, agora: Date = new Date()): Issue[] {
  return [
    ...checkTotais(doc),
    ...checkCnpj(doc.emitente.cnpj),
    ...checkData(doc.emissao, agora),
    ...checkChaveAcesso(doc.chaveAcesso, { cnpj: doc.emitente.cnpj, emissao: doc.emissao }),
  ];
}

export { checkChaveAcesso, dvChaveAcesso } from './chave-acesso.js';
export { checkCnpj, isValidCnpj, normalizeCnpj } from './cnpj.js';
export { checkData, parseEmissao } from './data.js';
export { checkTotais, TOLERANCIA_CENTAVOS } from './totais.js';
