import { createServer, type Server } from 'node:http';
import type { AddressInfo, LookupFunction } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  criarWebhookSender,
  lerHostsPermitidos,
  webhookUrlValida,
  type WebhookPayload,
} from '../../apps/api/src/infra/webhook.js';

const payload: WebhookPayload = { evento: 'documento.processado', id: '1', status: 'pronto', custoUsd: 0, precisaRevisao: false };

/** DNS falso: nome → endereços, sem consultar a rede. */
const dns = (...ips: string[]): LookupFunction => (_host, opts, cb) => {
  const lista = ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  if (opts.all) cb(null, lista);
  else cb(null, lista[0]!.address, lista[0]!.family);
};

describe('validação da URL de webhook', () => {
  it.each([
    'http://127.0.0.1/x',
    'http://2130706433/x',
    'http://0x7f.1/x',
    'http://0.0.0.0/',
    'http://10.1.2.3/',
    'http://172.16.0.1/',
    'http://192.168.0.10/',
    'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/',
    'http://224.0.0.1/',
    'http://[::1]/',
    'http://[::]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[fd00::1]/',
    'http://[fe80::1]/',
    'http://[64:ff9b::7f00:1]/',
    'http://[2002:7f00:1::]/',
    'http://localhost:3000/',
    'http://localhost./',
    'http://api.localhost/',
    'http://minio:9000/',
    'http://servico.internal/',
    'http://impressora.local/',
    'https://usuario:senha@exemplo.test/hook',
  ])('recusa %s', (url) => expect(webhookUrlValida(url)).toBe(false));

  it.each(['https://exemplo.test/hook', 'http://8.8.8.8/', 'https://[2606:4700:4700::1111]/'])('aceita %s', (url) =>
    expect(webhookUrlValida(url)).toBe(true),
  );

  it('libera somente os hosts configurados', () => {
    const permitidos = lerHostsPermitidos(' Localhost, 10.0.0.5 ,[::1],, ');
    expect(permitidos).toEqual(['localhost', '10.0.0.5', '::1']);
    expect(webhookUrlValida('http://LOCALHOST:8080/h', permitidos)).toBe(true);
    expect(webhookUrlValida('http://10.0.0.5/h', permitidos)).toBe(true);
    expect(webhookUrlValida('http://[::1]/h', permitidos)).toBe(true);
    expect(webhookUrlValida('http://10.0.0.6/h', permitidos)).toBe(false);
    expect(lerHostsPermitidos(undefined)).toEqual([]);
  });
});

describe('envio de webhook', () => {
  let servidor: Server;
  let porta: number;
  const pedidos: string[] = [];

  beforeAll(async () => {
    servidor = createServer((req, res) => {
      pedidos.push(req.url!);
      if (req.url === '/redireciona') res.writeHead(307, { location: '/interno' });
      res.end();
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    porta = (servidor.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((ok) => void servidor.close(() => ok())));

  it('não envia para IP interno gravado no registro', async () => {
    pedidos.length = 0;
    const log = vi.fn();
    await criarWebhookSender({ baseMs: 1, log })(`http://127.0.0.1:${porta}/a`, payload);
    expect(pedidos).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it.each([[['127.0.0.1']], [['8.8.8.8', '127.0.0.1']], [['::1']]])(
    'não envia quando o nome resolve para %j, e não tenta de novo',
    async (ips) => {
      pedidos.length = 0;
      const lookup = vi.fn(dns(...ips));
      const log = vi.fn();
      await criarWebhookSender({ baseMs: 1, lookup, log })(`http://rebind.test:${porta}/a`, payload);
      expect(pedidos).toEqual([]);
      expect(lookup).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('bloqueado'));
    },
  );

  it('envia para host liberado', async () => {
    pedidos.length = 0;
    const log = vi.fn();
    await criarWebhookSender({ hostsPermitidos: ['hook.test'], lookup: dns('127.0.0.1'), log })(
      `http://hook.test:${porta}/ok`,
      payload,
    );
    expect(pedidos).toEqual(['/ok']);
    expect(log).not.toHaveBeenCalled();
  });

  it('não segue redirecionamento', async () => {
    pedidos.length = 0;
    const log = vi.fn();
    await criarWebhookSender({ hostsPermitidos: ['127.0.0.1'], baseMs: 1, log })(
      `http://127.0.0.1:${porta}/redireciona`,
      payload,
    );
    expect(pedidos).toEqual(['/redireciona']);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('307'));
  });
});
