import type { Issue } from '../../schema/issue.js';

/** Folga para relógios dessincronizados entre emissor e servidor. */
const FOLGA_FUTURO_MS = 10 * 60 * 1000;
/** Documentos mais antigos que isso são plausíveis, mas incomuns. */
const ANOS_ANTIGO = 5;

const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

export function parseEmissao(emissao: string): Date | undefined {
  if (!ISO.test(emissao)) return undefined;
  const d = new Date(emissao);
  if (Number.isNaN(d.getTime())) return undefined;
  // Rejeita datas que o Date "corrigiria" (ex.: 2024-02-30 → 2024-03-01)
  const [y, m, day] = emissao.slice(0, 10).split('-').map(Number) as [number, number, number];
  const probe = new Date(Date.UTC(y, m - 1, day));
  if (probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== day) return undefined;
  return d;
}

export function checkData(emissao: string, agora: Date = new Date()): Issue[] {
  const field = 'emissao';
  const d = parseEmissao(emissao);
  if (!d) {
    return [{ field, code: 'DATA_INVALIDA', severity: 'error', message: `"${emissao}" não é uma data ISO válida` }];
  }
  if (d.getTime() > agora.getTime() + FOLGA_FUTURO_MS) {
    return [{ field, code: 'DATA_FUTURA', severity: 'error', message: `emissão ${emissao} é posterior a hoje` }];
  }
  const limite = new Date(agora);
  limite.setFullYear(limite.getFullYear() - ANOS_ANTIGO);
  if (d < limite) {
    return [{ field, code: 'DATA_ANTIGA', severity: 'warning', message: `emissão ${emissao} tem mais de ${ANOS_ANTIGO} anos` }];
  }
  return [];
}
