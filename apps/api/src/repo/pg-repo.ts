import type { Correcao } from '@nota-vision/core';
import type pg from 'pg';
import {
  calcularMetricas,
  type CorrecaoRegistro,
  type DocumentoRegistro,
  type DocumentosRepo,
  type Status,
} from './documentos-repo.js';

const COLUNAS: Record<keyof DocumentoRegistro, string> = {
  id: 'id',
  status: 'status',
  arquivoKey: 'arquivo_key',
  mimeType: 'mime_type',
  paginas: 'paginas',
  dados: 'dados',
  dadosModelo: 'dados_modelo',
  camposIncertos: 'campos_incertos',
  confianca: 'confianca',
  issues: 'issues',
  custoUsd: 'custo_usd',
  duracaoMs: 'duracao_ms',
  falhaEm: 'falha_em',
  erro: 'erro',
  webhookUrl: 'webhook_url',
  criadoEm: 'criado_em',
  revisadoEm: 'revisado_em',
  expiraEm: 'expira_em',
};
const JSON_COLS = new Set(['dados', 'dados_modelo', 'campos_incertos', 'confianca', 'issues']);

function toRow(patch: Partial<DocumentoRegistro>): [string[], unknown[]] {
  const cols: string[] = [];
  const vals: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    const col = COLUNAS[k as keyof DocumentoRegistro];
    if (!col) continue;
    cols.push(col);
    vals.push(JSON_COLS.has(col) && v !== undefined ? JSON.stringify(v) : v ?? null);
  }
  return [cols, vals];
}

function fromRow(r: Record<string, unknown>): DocumentoRegistro {
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(COLUNAS)) {
    const v = r[col];
    if (v !== null && v !== undefined) out[k] = v;
  }
  out.custoUsd = Number(r.custo_usd ?? 0);
  out.camposIncertos ??= [];
  out.confianca ??= {};
  out.issues ??= [];
  return out as unknown as DocumentoRegistro;
}

/** Repositório PostgreSQL (schema em db/init.sql). */
export class PgDocumentosRepo implements DocumentosRepo {
  constructor(private readonly pool: pg.Pool) {}

  async inserir(d: DocumentoRegistro) {
    const [cols, vals] = toRow(d);
    await this.pool.query(
      `INSERT INTO documentos (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`,
      vals,
    );
  }
  async atualizar(id: string, patch: Partial<DocumentoRegistro>) {
    const [cols, vals] = toRow(patch);
    if (!cols.length) return;
    await this.pool.query(
      `UPDATE documentos SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [id, ...vals],
    );
  }
  async obter(id: string) {
    const { rows } = await this.pool.query('SELECT * FROM documentos WHERE id = $1', [id]);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }
  async listar(filtro: { status?: Status; limite?: number } = {}) {
    const { rows } = await this.pool.query(
      `SELECT * FROM documentos WHERE ($1::text IS NULL OR status = $1) ORDER BY criado_em DESC LIMIT $2`,
      [filtro.status ?? null, filtro.limite ?? 100],
    );
    return rows.map(fromRow);
  }
  async registrarCorrecoes(documentoId: string, correcoes: Correcao[]) {
    for (const c of correcoes) {
      await this.pool.query(
        'INSERT INTO correcoes (documento_id, campo, valor_modelo, valor_correto) VALUES ($1, $2, $3, $4)',
        [documentoId, c.campo, JSON.stringify(c.valorModelo), JSON.stringify(c.valorCorreto)],
      );
    }
  }
  async listarCorrecoes(documentoId?: string): Promise<CorrecaoRegistro[]> {
    const { rows } = await this.pool.query(
      'SELECT * FROM correcoes WHERE ($1::uuid IS NULL OR documento_id = $1) ORDER BY id',
      [documentoId ?? null],
    );
    return rows.map((r) => ({
      documentoId: r.documento_id,
      campo: r.campo,
      valorModelo: r.valor_modelo,
      valorCorreto: r.valor_correto,
      corrigidoEm: r.corrigido_em,
    }));
  }
  async expirados(agora: Date) {
    const { rows } = await this.pool.query('SELECT * FROM documentos WHERE expira_em <= $1', [agora]);
    return rows.map(fromRow);
  }
  async remover(id: string) {
    await this.pool.query('DELETE FROM documentos WHERE id = $1', [id]);
  }
  async metricas() {
    const { rows } = await this.pool.query('SELECT * FROM documentos');
    return calcularMetricas(rows.map(fromRow), await this.listarCorrecoes());
  }
}
