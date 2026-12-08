import type { Issue } from '../../schema/issue.js';

/** Remove máscara. Mantém letras para o CNPJ alfanumérico (IN RFB 2.229/2024). */
export const normalizeCnpj = (cnpj: string): string => cnpj.replace(/[.\-/\s]/g, '').toUpperCase();

/** Valor de cada caractere no cálculo do DV: código ASCII − 48 (dígitos 0–9, A=17, B=18…). */
const charValue = (c: string): number => c.charCodeAt(0) - 48;

function dv(base: string): number {
  let peso = 2;
  let soma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    soma += charValue(base[i]!) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function isValidCnpj(cnpj: string): boolean {
  const c = normalizeCnpj(cnpj);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c)) return false;
  if (/^(\d)\1{13}$/.test(c)) return false;
  const d1 = dv(c.slice(0, 12));
  const d2 = dv(c.slice(0, 12) + d1);
  return c.endsWith(`${d1}${d2}`);
}

export function checkCnpj(cnpj: string | undefined): Issue[] {
  if (cnpj === undefined || isValidCnpj(cnpj)) return [];
  return [
    {
      field: 'emitente.cnpj',
      code: 'CNPJ_INVALIDO',
      severity: 'error',
      message: `CNPJ "${cnpj}" com formato ou dígito verificador inválido`,
    },
  ];
}
