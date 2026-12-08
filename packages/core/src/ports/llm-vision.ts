/** Porta para o modelo multimodal. O core não depende de SDK; adaptadores implementam isto. */

export interface ImagemEntrada {
  data: Buffer;
  mediaType: 'image/jpeg' | 'image/png';
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export type Turno =
  | { role: 'user'; imagens?: ImagemEntrada[]; texto: string }
  /** Resposta anterior do modelo (para o retry com feedback de validação). */
  | { role: 'assistant'; toolUseId: string; input: unknown }
  | { role: 'tool_result'; toolUseId: string; texto: string; isError: boolean };

export interface Uso {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export type RespostaLlm =
  | { tipo: 'tool_use'; toolUseId: string; input: unknown; uso: Uso; modelo: string }
  | { tipo: 'sem_tool'; texto: string; motivo: string; uso: Uso; modelo: string };

export interface LlmVisionClient {
  chamar(req: { system: string; tool: ToolDefinition; turnos: Turno[] }): Promise<RespostaLlm>;
}
