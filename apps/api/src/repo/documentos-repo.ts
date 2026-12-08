import type { ConfidenceMap, Correcao, Documento, Estagio, Issue, StatusDocumento } from '@nota-vision/core';

export type Status = StatusDocumento | 'processando';

export interface DocumentoRegistro {
  id: string;
  status: Status;
  arquivoKey: string;
  mimeType: string;
  paginas: number;
  /** Documento atual (após revisão, se houve). */
  dados?: Documento;
  /** O que o modelo extraiu, intocado — base para medir correções. */
  dadosModelo?: Documento;
  camposIncertos: string[];
  confianca: ConfidenceMap;
  issues: Issue[];
  custoUsd: number;
  duracaoMs?: number;
  falhaEm?: Estagio;
  erro?: string;
  webhookUrl?: string;
  criadoEm: Date;
  revisadoEm?: Date;
  expiraEm: Date;
}

export interface CorrecaoRegistro extends Correcao {
  documentoId: string;
  corrigidoEm: Date;
}

export interface Metricas {
  documentos: number;
  porStatus: Record<string, number>;
  custoTotalUsd: number;
  custoMedioUsd: number;
  taxaRevisao: number;
  correcoesPorCampo: Record<string, number>;
}

export interface DocumentosRepo {
  inserir(d: DocumentoRegistro): Promise<void>;
  atualizar(id: string, patch: Partial<DocumentoRegistro>): Promise<void>;
  obter(id: string): Promise<DocumentoRegistro | undefined>;
  listar(filtro?: { status?: Status; limite?: number }): Promise<DocumentoRegistro[]>;
  registrarCorrecoes(documentoId: string, correcoes: Correcao[]): Promise<void>;
  listarCorrecoes(documentoId?: string): Promise<CorrecaoRegistro[]>;
  expirados(agora: Date): Promise<DocumentoRegistro[]>;
  remover(id: string): Promise<void>;
  metricas(): Promise<Metricas>;
}

/** Normaliza campo de correção para agregação: "itens[3].valorTotal" → "itens[].valorTotal". */
export const campoGenerico = (campo: string): string => campo.replace(/\[\d+\]/g, '[]');

export function calcularMetricas(docs: DocumentoRegistro[], correcoes: CorrecaoRegistro[]): Metricas {
  const porStatus: Record<string, number> = {};
  for (const d of docs) porStatus[d.status] = (porStatus[d.status] ?? 0) + 1;
  const custoTotalUsd = docs.reduce((a, d) => a + d.custoUsd, 0);
  const extraidos = docs.filter((d) => d.dadosModelo);
  const foramRevisao = extraidos.filter((d) => d.status === 'revisao' || d.revisadoEm);
  const correcoesPorCampo: Record<string, number> = {};
  for (const c of correcoes) {
    const k = campoGenerico(c.campo);
    correcoesPorCampo[k] = (correcoesPorCampo[k] ?? 0) + 1;
  }
  return {
    documentos: docs.length,
    porStatus,
    custoTotalUsd,
    custoMedioUsd: docs.length ? custoTotalUsd / docs.length : 0,
    taxaRevisao: extraidos.length ? foramRevisao.length / extraidos.length : 0,
    correcoesPorCampo,
  };
}

export class MemoryDocumentosRepo implements DocumentosRepo {
  private readonly docs = new Map<string, DocumentoRegistro>();
  private readonly correcoes: CorrecaoRegistro[] = [];

  async inserir(d: DocumentoRegistro) {
    this.docs.set(d.id, structuredClone(d));
  }
  async atualizar(id: string, patch: Partial<DocumentoRegistro>) {
    const d = this.docs.get(id);
    if (d) this.docs.set(id, { ...d, ...structuredClone(patch) });
  }
  async obter(id: string) {
    const d = this.docs.get(id);
    return d && structuredClone(d);
  }
  async listar(filtro: { status?: Status; limite?: number } = {}) {
    return [...this.docs.values()]
      .filter((d) => !filtro.status || d.status === filtro.status)
      .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime())
      .slice(0, filtro.limite ?? 100)
      .map((d) => structuredClone(d));
  }
  async registrarCorrecoes(documentoId: string, correcoes: Correcao[]) {
    const agora = new Date();
    this.correcoes.push(...correcoes.map((c) => ({ ...c, documentoId, corrigidoEm: agora })));
  }
  async listarCorrecoes(documentoId?: string) {
    return this.correcoes.filter((c) => !documentoId || c.documentoId === documentoId);
  }
  async expirados(agora: Date) {
    return [...this.docs.values()].filter((d) => d.expiraEm <= agora);
  }
  async remover(id: string) {
    this.docs.delete(id);
    for (let i = this.correcoes.length - 1; i >= 0; i--) if (this.correcoes[i]!.documentoId === id) this.correcoes.splice(i, 1);
  }
  async metricas() {
    return calcularMetricas([...this.docs.values()], this.correcoes);
  }
}
