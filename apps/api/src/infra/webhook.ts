import { lookup as dnsLookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

export interface WebhookPayload {
  evento: 'documento.processado' | 'documento.revisado';
  id: string;
  status: string;
  custoUsd: number;
  precisaRevisao: boolean;
}

export type WebhookSender = (url: string, payload: WebhookPayload) => Promise<void>;

// Faixas que um webhook nunca alcança sem liberação explícita (privadas, loopback, link-local, reservadas).
const IPV4_BLOQUEADOS = new BlockList();
for (const [rede, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) IPV4_BLOQUEADOS.addSubnet(rede, bits, 'ipv4');

// Em IPv6 vale o contrário: só o unicast global (2000::/3) passa, menos túneis e documentação.
const IPV6_GLOBAL = new BlockList();
IPV6_GLOBAL.addSubnet('2000::', 3, 'ipv6');
const IPV6_BLOQUEADOS = new BlockList();
for (const [rede, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const)
  IPV6_BLOQUEADOS.addSubnet(rede, bits, 'ipv6');

function ipPublico(ip: string): boolean {
  if (isIP(ip) === 4) return !IPV4_BLOQUEADOS.check(ip, 'ipv4');
  return IPV6_GLOBAL.check(ip, 'ipv6') && !IPV6_BLOQUEADOS.check(ip, 'ipv6');
}

/** "[::1]" → "::1", "Host." → "host". */
const normalizarHost = (h: string) => h.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

/** Lê WEBHOOK_HOSTS_PERMITIDOS: nomes ou IPs separados por vírgula, sem porta. */
export const lerHostsPermitidos = (valor: string | undefined): string[] =>
  (valor ?? '').split(',').map(normalizarHost).filter(Boolean);

/**
 * Só aceita http(s) para destinos públicos, ou hosts liberados por configuração.
 * Nomes são conferidos de novo na conexão, depois do DNS (ver criarTransporte).
 */
export function webhookUrlValida(url: string, hostsPermitidos: readonly string[] = []): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password) return false;
  const host = normalizarHost(u.hostname);
  if (hostsPermitidos.includes(host)) return true;
  if (isIP(host)) return ipPublico(host);
  // Nome sem ponto (localhost, minio) ou de rede local não é destino público.
  return host.includes('.') && !/\.(localhost|local|internal)$/.test(host);
}

class DestinoBloqueadoError extends Error {}

export type Transporte = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal; redirect: 'manual' },
) => Promise<{ ok: boolean; status: number }>;

/**
 * POST com node:http: não segue redirecionamento e valida os IPs no próprio lookup da conexão,
 * para o DNS não poder trocar o endereço entre a conferência e o envio (DNS rebinding).
 */
function criarTransporte(hostsPermitidos: readonly string[], resolver: LookupFunction): Transporte {
  return (url, { method, headers, body, signal }) =>
    new Promise((resolve, reject) => {
      const u = new URL(url);
      const liberado = hostsPermitidos.includes(normalizarHost(u.hostname));
      const lookup: LookupFunction = (hostname, opts, cb) =>
        resolver(hostname, { ...opts, all: true }, (erro, enderecos) => {
          if (erro) return cb(erro, '');
          const lista = enderecos as { address: string; family: number }[];
          if (!lista.length || (!liberado && !lista.every((e) => ipPublico(e.address)))) {
            return cb(new DestinoBloqueadoError(`${hostname} resolve para endereço interno`), '');
          }
          if (opts.all) cb(null, lista);
          else cb(null, lista[0]!.address, lista[0]!.family);
        });
      const enviar = u.protocol === 'https:' ? httpsRequest : httpRequest;
      const req = enviar(u, { method, headers, signal, lookup, agent: false }, (res) => {
        res.resume(); // o corpo da resposta não interessa
        const status = res.statusCode ?? 0;
        resolve({ ok: status >= 200 && status < 300, status });
      });
      req.on('error', reject);
      req.end(body);
    });
}

/**
 * POST JSON com até `tentativas` tentativas e backoff exponencial.
 * Falha de webhook nunca derruba o processamento — só é registrada.
 */
export function criarWebhookSender(
  opts: {
    tentativas?: number;
    baseMs?: number;
    fetchFn?: Transporte;
    log?: (msg: string) => void;
    hostsPermitidos?: readonly string[];
    lookup?: LookupFunction;
  } = {},
): WebhookSender {
  const { tentativas = 3, baseMs = 500, log = console.warn, hostsPermitidos = [] } = opts;
  const transporte = opts.fetchFn ?? criarTransporte(hostsPermitidos, opts.lookup ?? (dnsLookup as LookupFunction));
  return async (url, payload) => {
    // Revalida aqui também: a URL pode vir de um registro gravado com outra configuração.
    if (!webhookUrlValida(url, hostsPermitidos)) return log(`webhook ${url} bloqueado: destino não permitido`);
    for (let i = 1; i <= tentativas; i++) {
      try {
        const r = await transporte(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5000),
          redirect: 'manual',
        });
        if (r.ok) return;
        if (r.status < 500 && r.status !== 429) {
          log(`webhook ${url} rejeitado com ${r.status}; sem nova tentativa`);
          return;
        }
      } catch (e) {
        if (e instanceof DestinoBloqueadoError) return log(`webhook ${url} bloqueado: ${e.message}`);
        /* rede: tenta de novo */
      }
      if (i < tentativas) await new Promise((res) => setTimeout(res, baseMs * 2 ** (i - 1)));
    }
    log(`webhook ${url} falhou após ${tentativas} tentativas`);
  };
}
