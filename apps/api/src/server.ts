import { AnthropicVisionClient, MemoryStorage, type Storage } from '@nota-vision/core';
import pg from 'pg';
import { buildApp } from './app.js';
import { S3Storage } from './infra/s3-storage.js';
import { criarWebhookSender, lerHostsPermitidos } from './infra/webhook.js';
import { MemoryDocumentosRepo, type DocumentosRepo } from './repo/documentos-repo.js';
import { PgDocumentosRepo } from './repo/pg-repo.js';
import { DocumentosService } from './service.js';

// Carrega o .env da raiz, se existir (Node 20.12+).
try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  /* sem .env: usa o ambiente */
}
const env = process.env;

// Sem DATABASE_URL/S3_ENDPOINT roda em memória — útil para demo sem Docker.
const repo: DocumentosRepo = env.DATABASE_URL
  ? new PgDocumentosRepo(new pg.Pool({ connectionString: env.DATABASE_URL }))
  : new MemoryDocumentosRepo();
const storage: Storage = env.S3_ENDPOINT ? S3Storage.fromEnv(env) : new MemoryStorage();

const webhookHostsPermitidos = lerHostsPermitidos(env.WEBHOOK_HOSTS_PERMITIDOS);

const service = new DocumentosService({
  repo,
  storage,
  llm: new AnthropicVisionClient(),
  webhook: criarWebhookSender({ hostsPermitidos: webhookHostsPermitidos }),
  retencaoDias: Number(env.RETENCAO_DIAS ?? 30),
});

const app = await buildApp({ service, repo, storage, webhookHostsPermitidos }, { logger: true, corsOrigin: env.CORS_ORIGIN });

const expurgo = async () => {
  const n = await service.expurgar().catch((e) => (app.log.error(e), 0));
  if (n) app.log.info(`retenção: ${n} documento(s) expurgado(s)`);
};
await expurgo();
setInterval(expurgo, 60 * 60 * 1000).unref();

await app.listen({ port: Number(env.PORT ?? 3000), host: env.HOST ?? '127.0.0.1' });
