import { readFileSync } from 'node:fs';
import type { RespostaLlm } from '../../../packages/core/src/index.js';

export type NomeGravacao = 'cupom-ok' | 'cupom-total-errado' | 'schema-invalido' | 'recusa';

export const gravacao = (nome: NomeGravacao): RespostaLlm =>
  JSON.parse(readFileSync(new URL(`./${nome}.json`, import.meta.url), 'utf8')) as RespostaLlm;
