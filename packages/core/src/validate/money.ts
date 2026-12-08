/** Converte reais em centavos inteiros, evitando erro de ponto flutuante. */
export const toCents = (v: number): number => Math.round(v * 100);

export const formatBRL = (cents: number): string => (cents / 100).toFixed(2);
