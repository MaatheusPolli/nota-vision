// Tipos espelham o contrato JSON da API (o front não importa o core, que depende de Node).

export type Confidence = 'high' | 'medium' | 'low';
export type Status = 'processando' | 'pronto' | 'revisao' | 'partial' | 'erro';

export interface Item {
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
}

export interface Documento {
  tipo: 'cupom' | 'nfe' | 'recibo' | 'desconhecido';
  emitente: { nome: string; cnpj?: string };
  emissao: string;
  itens: Item[];
  subtotal: number;
  desconto: number;
  total: number;
  formaPagamento?: string;
  chaveAcesso?: string;
}

export interface Issue {
  field: string;
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface Registro {
  id: string;
  status: Status;
  mimeType: string;
  paginas: number;
  dados?: Documento;
  dadosModelo?: Documento;
  camposIncertos: string[];
  confianca: Record<string, Confidence>;
  issues: Issue[];
  custoUsd: number;
  duracaoMs?: number;
  falhaEm?: string;
  erro?: string;
  criadoEm: string;
  revisadoEm?: string;
  expiraEm: string;
}

export interface Metricas {
  documentos: number;
  porStatus: Record<string, number>;
  custoTotalUsd: number;
  custoMedioUsd: number;
  taxaRevisao: number;
  correcoesPorCampo: Record<string, number>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detalhes: string[] = [],
  ) {
    super(message);
  }
}

const BASE = '/api';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(BASE + path, init);
  const body = r.headers.get('content-type')?.includes('json') ? await r.json() : undefined;
  if (!r.ok) throw new ApiError(body?.erro ?? `HTTP ${r.status}`, r.status, body?.detalhes);
  return body as T;
}

export const api = {
  listar: (status?: Status) => req<Registro[]>(`/documentos${status ? `?status=${status}` : ''}`),
  obter: (id: string) => req<Registro>(`/documentos/${id}`),
  fila: () => req<Registro[]>('/revisao'),
  metricas: () => req<Metricas>('/metricas'),
  enviar: (arquivo: File) => {
    const fd = new FormData();
    fd.append('arquivo', arquivo);
    return req<Registro>('/documentos?aguardar=true', { method: 'POST', body: fd });
  },
  revisar: (id: string, documento: Documento) =>
    req<Registro>(`/revisao/${id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ documento }),
    }),
  paginaUrl: (id: string, n: number) => `${BASE}/documentos/${id}/paginas/${n}`,
  exportUrl: (id: string, formato: 'json' | 'csv') => `${BASE}/documentos/${id}/export.${formato}`,
  exportTodosUrl: () => `${BASE}/export.csv`,
};

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const usd = (v: number) => `US$ ${v.toFixed(4)}`;
