import { randomUUID } from 'node:crypto';
import {
  checkConsistency,
  computeConfidence,
  diffCorrecoes,
  processDocument,
  validarArquivo,
  type Documento,
  type LlmVisionClient,
  type Storage,
  type TipoArquivo,
} from '@nota-vision/core';
import type { DocumentoRegistro, DocumentosRepo } from './repo/documentos-repo.js';
import type { WebhookSender } from './infra/webhook.js';

const MIME: Record<TipoArquivo, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  pdf: 'application/pdf',
};

export interface ServiceDeps {
  repo: DocumentosRepo;
  storage: Storage;
  llm: LlmVisionClient;
  webhook: WebhookSender;
  retencaoDias: number;
  agora?: () => Date;
}

export const paginaKey = (id: string, n: number) => `${id}/pagina-${n}.jpg`;

export class DocumentosService {
  private readonly emAndamento = new Map<string, Promise<void>>();
  private readonly agora: () => Date;

  constructor(private readonly deps: ServiceDeps) {
    this.agora = deps.agora ?? (() => new Date());
  }

  /** Valida, guarda o original e agenda o processamento. Lança ArquivoInvalidoError. */
  async receber(arquivo: Buffer, opts: { webhookUrl?: string } = {}): Promise<DocumentoRegistro> {
    const tipo = validarArquivo(arquivo);
    const id = randomUUID();
    const criadoEm = this.agora();
    const reg: DocumentoRegistro = {
      id,
      status: 'processando',
      arquivoKey: `${id}/original`,
      mimeType: MIME[tipo],
      paginas: 0,
      camposIncertos: [],
      confianca: {},
      issues: [],
      custoUsd: 0,
      webhookUrl: opts.webhookUrl,
      criadoEm,
      expiraEm: new Date(criadoEm.getTime() + this.deps.retencaoDias * 86_400_000),
    };
    await this.deps.storage.put(reg.arquivoKey, arquivo, reg.mimeType);
    await this.deps.repo.inserir(reg);

    const p = this.processar(id, arquivo).finally(() => this.emAndamento.delete(id));
    this.emAndamento.set(id, p);
    return reg;
  }

  /** Espera o processamento em andamento (usado por `?aguardar=true` e testes). */
  async aguardar(id: string): Promise<void> {
    await this.emAndamento.get(id);
  }

  private async processar(id: string, arquivo: Buffer): Promise<void> {
    let patch: Partial<DocumentoRegistro>;
    try {
      const r = await processDocument(arquivo, { llm: this.deps.llm, agora: this.agora });
      for (const p of r.paginas) await this.deps.storage.put(paginaKey(id, p.numero), p.imagem, p.mediaType);
      patch = {
        status: r.status,
        paginas: r.paginas.length,
        dados: r.documento,
        dadosModelo: r.documento,
        camposIncertos: r.camposIncertos,
        confianca: r.confianca,
        issues: r.issues,
        custoUsd: r.custoUsd,
        duracaoMs: r.duracaoMs,
        falhaEm: r.falhaEm,
        erro: r.erro,
      };
    } catch (e) {
      patch = { status: 'erro', erro: e instanceof Error ? e.message : String(e) };
    }
    await this.deps.repo.atualizar(id, patch);
    await this.notificar(id, 'documento.processado');
  }

  /**
   * Revisor confirma o documento. Recalcula consistência (para mostrar o que ainda diverge),
   * registra cada diferença em relação ao modelo e conclui como `pronto`: o humano é a última palavra.
   */
  async revisar(id: string, corrigido: Documento): Promise<DocumentoRegistro | undefined> {
    const reg = await this.deps.repo.obter(id);
    if (!reg) return undefined;
    if (!reg.dadosModelo) throw new EstadoInvalidoError(`documento em status ${reg.status} não tem extração para revisar`);

    const issues = checkConsistency(corrigido, this.agora());
    const confianca = computeConfidence(corrigido, issues);
    const base = reg.dados ?? reg.dadosModelo;
    // Correções são medidas contra o modelo; mas só registra o que mudou nesta revisão (evita duplicar).
    const mudouAgora = new Set(diffCorrecoes(base, corrigido).map((c) => c.campo));
    const correcoes = diffCorrecoes(reg.dadosModelo, corrigido).filter((c) => mudouAgora.has(c.campo));
    await this.deps.repo.registrarCorrecoes(id, correcoes);
    await this.deps.repo.atualizar(id, { status: 'pronto', dados: corrigido, issues, confianca, revisadoEm: this.agora() });
    await this.notificar(id, 'documento.revisado');
    return this.deps.repo.obter(id);
  }

  /** Expurgo de retenção: apaga arquivos e registros vencidos. */
  async expurgar(): Promise<number> {
    const vencidos = await this.deps.repo.expirados(this.agora());
    for (const d of vencidos) {
      await this.deps.storage.delete(d.arquivoKey);
      for (let n = 1; n <= d.paginas; n++) await this.deps.storage.delete(paginaKey(d.id, n));
      await this.deps.repo.remover(d.id);
    }
    return vencidos.length;
  }

  private async notificar(id: string, evento: 'documento.processado' | 'documento.revisado') {
    const d = await this.deps.repo.obter(id);
    if (!d?.webhookUrl) return;
    await this.deps.webhook(d.webhookUrl, {
      evento,
      id,
      status: d.status,
      custoUsd: d.custoUsd,
      precisaRevisao: d.status === 'revisao',
    });
  }
}

export class EstadoInvalidoError extends Error {}
