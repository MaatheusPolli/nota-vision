import type { Issue } from '../../schema/issue.js';
import { normalizeCnpj } from './cnpj.js';
import { parseEmissao } from './data.js';

/** DV da chave de acesso: módulo 11, pesos 2..9 da direita para a esquerda. */
export function dvChaveAcesso(base43: string): number {
  let peso = 2;
  let soma = 0;
  for (let i = base43.length - 1; i >= 0; i--) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/**
 * Layout (44): cUF(2) AAMM(4) CNPJ(14) mod(2) série(3) nNF(9) tpEmis(1) cNF(8) DV(1).
 * Verifica DV e, quando possível, coerência com CNPJ do emitente e data de emissão.
 */
export function checkChaveAcesso(
  chave: string | undefined,
  ctx: { cnpj?: string; emissao?: string } = {},
): Issue[] {
  if (chave === undefined) return [];
  const field = 'chaveAcesso';
  if (!/^\d{44}$/.test(chave)) {
    return [{ field, code: 'CHAVE_FORMATO', severity: 'error', message: 'chave de acesso deve ter 44 dígitos' }];
  }
  if (dvChaveAcesso(chave.slice(0, 43)) !== Number(chave[43])) {
    return [{ field, code: 'CHAVE_DV_INVALIDO', severity: 'error', message: 'dígito verificador da chave de acesso não confere' }];
  }

  const issues: Issue[] = [];
  const mes = Number(chave.slice(4, 6));
  if (mes < 1 || mes > 12) {
    issues.push({ field, code: 'CHAVE_AAMM_INVALIDO', severity: 'error', message: `mês ${mes} inválido na chave` });
  }
  if (ctx.cnpj && normalizeCnpj(ctx.cnpj) !== chave.slice(6, 20)) {
    issues.push({ field, code: 'CHAVE_CNPJ_DIVERGENTE', severity: 'warning', message: 'CNPJ da chave difere do CNPJ do emitente' });
  }
  const d = ctx.emissao ? parseEmissao(ctx.emissao) : undefined;
  if (d) {
    const aamm = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (aamm !== chave.slice(2, 6)) {
      issues.push({
        field,
        code: 'CHAVE_DATA_DIVERGENTE',
        severity: 'warning',
        message: `AAMM da chave (${chave.slice(2, 6)}) difere da emissão (${aamm})`,
      });
    }
  }
  return issues;
}
