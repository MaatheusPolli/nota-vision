import { DocumentoSchema, formatPath } from '@nota-vision/core';
import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.js';
import { EstadoInvalidoError } from '../service.js';
import { publico } from './documentos.js';

export async function revisaoRoutes(app: FastifyInstance, { service, repo }: AppDeps) {
  /** Fila de revisão: só documentos com algum campo `low`, mais antigos primeiro. */
  app.get('/revisao', async () => {
    const docs = await repo.listar({ status: 'revisao', limite: 500 });
    return docs.reverse().map(publico);
  });

  app.put<{ Params: { id: string }; Body: { documento?: unknown } }>('/revisao/:id', async (req, reply) => {
    const parsed = DocumentoSchema.strict().safeParse(req.body?.documento);
    if (!parsed.success) {
      return reply.code(422).send({
        erro: 'documento inválido',
        detalhes: parsed.error.issues.map((i) => `${formatPath(i.path)}: ${i.message}`),
      });
    }
    try {
      const d = await service.revisar(req.params.id, parsed.data);
      if (!d) return reply.code(404).send({ erro: 'documento não encontrado' });
      return { ...publico(d), correcoes: await repo.listarCorrecoes(d.id) };
    } catch (e) {
      if (e instanceof EstadoInvalidoError) return reply.code(409).send({ erro: e.message });
      throw e;
    }
  });
}
