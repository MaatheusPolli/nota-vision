import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { TAMANHO_MAXIMO, type Storage } from '@nota-vision/core';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DocumentosRepo } from './repo/documentos-repo.js';
import { documentosRoutes } from './routes/documentos.js';
import { revisaoRoutes } from './routes/revisao.js';
import type { DocumentosService } from './service.js';

export interface AppDeps {
  service: DocumentosService;
  repo: DocumentosRepo;
  storage: Storage;
}

export async function buildApp(deps: AppDeps, opts: { logger?: boolean; corsOrigin?: string } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 2 * 1024 * 1024 });
  await app.register(cors, { origin: opts.corsOrigin ?? 'http://localhost:5173' });
  await app.register(multipart, { limits: { fileSize: TAMANHO_MAXIMO + 1, files: 1 } });
  app.get('/health', async () => ({ ok: true }));
  await app.register(async (a) => documentosRoutes(a, deps));
  await app.register(async (a) => revisaoRoutes(a, deps));
  return app;
}
