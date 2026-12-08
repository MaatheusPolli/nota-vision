export interface WebhookPayload {
  evento: 'documento.processado' | 'documento.revisado';
  id: string;
  status: string;
  custoUsd: number;
  precisaRevisao: boolean;
}

export type WebhookSender = (url: string, payload: WebhookPayload) => Promise<void>;

/**
 * POST JSON com até `tentativas` tentativas e backoff exponencial.
 * Falha de webhook nunca derruba o processamento — só é registrada.
 */
export function criarWebhookSender(
  opts: { tentativas?: number; baseMs?: number; fetchFn?: typeof fetch; log?: (msg: string) => void } = {},
): WebhookSender {
  const { tentativas = 3, baseMs = 500, fetchFn = fetch, log = console.warn } = opts;
  return async (url, payload) => {
    for (let i = 1; i <= tentativas; i++) {
      try {
        const r = await fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5000),
        });
        if (r.ok) return;
        if (r.status < 500 && r.status !== 429) {
          log(`webhook ${url} rejeitado com ${r.status}; sem nova tentativa`);
          return;
        }
      } catch {
        /* rede: tenta de novo */
      }
      if (i < tentativas) await new Promise((res) => setTimeout(res, baseMs * 2 ** (i - 1)));
    }
    log(`webhook ${url} falhou após ${tentativas} tentativas`);
  };
}

/** Só aceita http(s) — evita file:, gopher: etc. */
export function webhookUrlValida(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}
