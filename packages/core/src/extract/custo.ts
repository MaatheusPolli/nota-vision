import type { Uso } from '../ports/llm-vision.js';

/** US$ por 1M tokens. Atualize junto com a tabela de preços da Anthropic. */
export const PRECOS: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-haiku-4-5': { input: 1, output: 5, cacheRead: 0.1 },
};

const CACHE_WRITE_MULT = 1.25;

export function custoUsd(modelo: string, uso: Uso): number {
  const p = PRECOS[modelo] ?? PRECOS['claude-opus-5']!;
  const custo =
    uso.inputTokens * p.input +
    uso.outputTokens * p.output +
    (uso.cacheReadTokens ?? 0) * p.cacheRead +
    (uso.cacheWriteTokens ?? 0) * p.input * CACHE_WRITE_MULT;
  return custo / 1_000_000;
}

export const somarUso = (a: Uso, b: Uso): Uso => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: (a.cacheReadTokens ?? 0) + (b.cacheReadTokens ?? 0),
  cacheWriteTokens: (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0),
});
