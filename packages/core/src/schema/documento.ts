import { z } from 'zod';
import { ItemSchema } from './item.js';

export const DocumentoSchema = z.object({
  tipo: z.enum(['cupom', 'nfe', 'recibo', 'desconhecido']),
  emitente: z.object({
    nome: z.string().min(1),
    cnpj: z.string().optional().describe('CNPJ do emitente, com ou sem máscara'),
  }),
  emissao: z.string().describe('Data/hora de emissão em ISO 8601'),
  itens: z.array(ItemSchema),
  subtotal: z.number().nonnegative(),
  desconto: z.number().nonnegative().default(0),
  total: z.number().nonnegative(),
  formaPagamento: z.string().optional(),
  chaveAcesso: z
    .string()
    .regex(/^\d{44}$/, 'chave de acesso deve ter 44 dígitos')
    .optional()
    .describe('Chave de acesso de 44 dígitos, sem espaços'),
});

export type Documento = z.infer<typeof DocumentoSchema>;

/** Saída da tool de extração: o documento + os campos em que o modelo declarou incerteza. */
export const ExtracaoSchema = DocumentoSchema.extend({
  camposIncertos: z
    .array(z.string())
    .default([])
    .describe('Caminhos dos campos ilegíveis ou incertos, ex.: "total", "itens[2].valorTotal"'),
});

export type Extracao = z.infer<typeof ExtracaoSchema>;

export type ParseResult<T> = { ok: true; data: T } | { ok: false; errors: string[] };

/** Valida uma resposta arbitrária e devolve mensagens legíveis ("itens[1].quantidade: ..."). */
export function parseExtracao(raw: unknown): ParseResult<Extracao> {
  const r = ExtracaoSchema.strict().safeParse(raw);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${formatPath(i.path)}: ${i.message}`) };
}

export function formatPath(path: (string | number)[]): string {
  if (path.length === 0) return '(raiz)';
  return path.reduce<string>(
    (acc, p) => (typeof p === 'number' ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p),
    '',
  );
}
