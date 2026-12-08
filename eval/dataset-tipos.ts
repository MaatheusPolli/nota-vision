import type { Documento } from '../packages/core/src/index.js';

export interface ItemDataset {
  id: string;
  /** Caminho relativo a eval/dataset/. */
  imagem: string;
  gabarito: Documento;
  /** Erros injetados na resposta simulada (vazio = resposta perfeita). */
  errosSimulados: string[];
}
