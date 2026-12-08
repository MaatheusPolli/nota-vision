import { extrair, ExtracaoError } from '../extract/extractor.js';
import type { LlmVisionClient, Uso } from '../ports/llm-vision.js';
import { preprocessar, type Pagina } from '../preprocess/index.js';
import type { Documento } from '../schema/documento.js';
import type { Issue } from '../schema/issue.js';
import { computeConfidence, needsReview, type ConfidenceMap } from '../validate/confidence.js';
import { checkConsistency } from '../validate/consistency/index.js';

export type Estagio = 'preprocess' | 'extract' | 'validate';
export type StatusDocumento = 'pronto' | 'revisao' | 'partial' | 'erro';

export interface ResultadoPipeline {
  status: StatusDocumento;
  /** Estágio que falhou, quando status é partial/erro. */
  falhaEm?: Estagio;
  erro?: string;
  paginas: Pagina[];
  documento?: Documento;
  camposIncertos: string[];
  issues: Issue[];
  confianca: ConfidenceMap;
  uso: Uso;
  custoUsd: number;
  modelo?: string;
  duracaoMs: number;
}

export interface PipelineDeps {
  llm: LlmVisionClient;
  agora?: () => Date;
  forcarRetrato?: boolean;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * arquivo → pré-processamento → extração → consistência → confiança.
 * Cada estágio acrescenta ao resultado; uma falha não descarta o que os anteriores produziram
 * (status `partial`: páginas prontas e custo já gasto ficam registrados).
 */
export async function processDocument(arquivo: Buffer, deps: PipelineDeps): Promise<ResultadoPipeline> {
  const agora = deps.agora ?? (() => new Date());
  const inicio = Date.now();
  const r: ResultadoPipeline = {
    status: 'erro',
    paginas: [],
    camposIncertos: [],
    issues: [],
    confianca: {},
    uso: { inputTokens: 0, outputTokens: 0 },
    custoUsd: 0,
    duracaoMs: 0,
  };
  const fim = (patch: Partial<ResultadoPipeline>): ResultadoPipeline =>
    Object.assign(r, patch, { duracaoMs: Date.now() - inicio });

  try {
    r.paginas = (await preprocessar(arquivo, { forcarRetrato: deps.forcarRetrato })).paginas;
  } catch (e) {
    return fim({ status: 'erro', falhaEm: 'preprocess', erro: msg(e) });
  }

  try {
    const ex = await extrair(
      deps.llm,
      r.paginas.map((p) => ({ data: p.imagem, mediaType: p.mediaType })),
    );
    const { camposIncertos, ...documento } = ex.extracao;
    Object.assign(r, { documento, camposIncertos, uso: ex.uso, custoUsd: ex.custoUsd, modelo: ex.modelo });
  } catch (e) {
    if (e instanceof ExtracaoError) Object.assign(r, { uso: e.detalhes.uso, custoUsd: e.detalhes.custoUsd });
    return fim({ status: 'partial', falhaEm: 'extract', erro: msg(e) });
  }

  try {
    const doc = r.documento!;
    r.issues = checkConsistency(doc, agora());
    r.confianca = computeConfidence(doc, r.issues, r.camposIncertos);
  } catch (e) {
    return fim({ status: 'partial', falhaEm: 'validate', erro: msg(e) });
  }

  return fim({ status: needsReview(r.confianca) ? 'revisao' : 'pronto' });
}
