import { zodToJsonSchema } from 'zod-to-json-schema';
import { ExtracaoSchema } from '../schema/documento.js';
import type { ToolDefinition } from '../ports/llm-vision.js';

export const TOOL_NAME = 'registrar_documento';

/**
 * Tool definition derivada do MESMO Zod que valida a resposta — os dois não têm como divergir.
 * `strict()` vira `additionalProperties: false`, então campos inventados são rejeitados nas duas pontas.
 */
export function buildToolDefinition(): ToolDefinition {
  const { $schema: _s, ...schema } = zodToJsonSchema(ExtracaoSchema.strict(), {
    target: 'jsonSchema7',
    $refStrategy: 'none',
  }) as Record<string, unknown>;
  return {
    name: TOOL_NAME,
    description:
      'Registra os dados estruturados extraídos de um cupom fiscal, NF-e/DANFE ou recibo. ' +
      'Chame exatamente uma vez com todos os campos lidos do documento.',
    input_schema: schema,
  };
}
