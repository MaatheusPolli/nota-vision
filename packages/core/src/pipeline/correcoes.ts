import type { Documento } from '../schema/documento.js';

export interface Correcao {
  campo: string;
  valorModelo: unknown;
  valorCorreto: unknown;
}

function folhas(v: unknown, prefixo: string, out: Map<string, unknown>): void {
  if (Array.isArray(v)) {
    v.forEach((x, i) => folhas(x, `${prefixo}[${i}]`, out));
    if (v.length === 0) out.set(prefixo, []);
  } else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) folhas(x, prefixo ? `${prefixo}.${k}` : k, out);
  } else {
    out.set(prefixo, v);
  }
}

/**
 * Compara o que o modelo extraiu com o que o revisor confirmou, campo a campo (caminhos iguais
 * aos da confiança: "total", "itens[2].valorTotal"). Cada diferença vira dado de avaliação.
 */
export function diffCorrecoes(modelo: Documento, corrigido: Documento): Correcao[] {
  const a = new Map<string, unknown>();
  const b = new Map<string, unknown>();
  folhas(modelo, '', a);
  folhas(corrigido, '', b);
  const campos = new Set([...a.keys(), ...b.keys()]);
  const out: Correcao[] = [];
  for (const campo of campos) {
    const va = a.get(campo);
    const vb = b.get(campo);
    if (JSON.stringify(va) !== JSON.stringify(vb)) out.push({ campo, valorModelo: va ?? null, valorCorreto: vb ?? null });
  }
  return out.sort((x, y) => x.campo.localeCompare(y.campo));
}
