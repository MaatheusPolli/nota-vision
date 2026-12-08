import Anthropic from '@anthropic-ai/sdk';
import type { LlmVisionClient, RespostaLlm, ToolDefinition, Turno } from '../ports/llm-vision.js';

export const MODELO_PADRAO = 'claude-opus-5';

/** Adaptador real da porta LlmVisionClient usando o SDK oficial. Não é usado na CI. */
export class AnthropicVisionClient implements LlmVisionClient {
  constructor(
    private readonly client: Anthropic = new Anthropic(),
    private readonly modelo: string = process.env.ANTHROPIC_MODEL ?? MODELO_PADRAO,
  ) {}

  async chamar(req: { system: string; tool: ToolDefinition; turnos: Turno[] }): Promise<RespostaLlm> {
    const response = await this.client.messages.create({
      model: this.modelo,
      max_tokens: 16000,
      // Prefixo estável (tool + system) é cacheado entre documentos.
      system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
      tools: [req.tool as Anthropic.Tool],
      // `auto` + instrução no prompt funciona em todos os modelos atuais
      // (alguns rejeitam tool_choice forçado); a validação Zod garante o formato.
      tool_choice: { type: 'auto' },
      output_config: { effort: 'medium' },
      messages: toMessages(req.turnos),
    });

    const uso = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
    };
    const toolUse = response.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (toolUse && response.stop_reason === 'tool_use') {
      return { tipo: 'tool_use', toolUseId: toolUse.id, input: toolUse.input, uso, modelo: response.model };
    }
    const texto = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
    return { tipo: 'sem_tool', texto, motivo: response.stop_reason ?? 'desconhecido', uso, modelo: response.model };
  }
}

function toMessages(turnos: Turno[]): Anthropic.MessageParam[] {
  return turnos.map((t): Anthropic.MessageParam => {
    switch (t.role) {
      case 'user':
        return {
          role: 'user',
          content: [
            ...(t.imagens ?? []).map(
              (img): Anthropic.ImageBlockParam => ({
                type: 'image',
                source: { type: 'base64', media_type: img.mediaType, data: img.data.toString('base64') },
              }),
            ),
            { type: 'text', text: t.texto },
          ],
        };
      case 'assistant':
        return {
          role: 'assistant',
          content: [{ type: 'tool_use', id: t.toolUseId, name: 'registrar_documento', input: t.input }],
        };
      case 'tool_result':
        return {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: t.toolUseId, content: t.texto, is_error: t.isError }],
        };
    }
  });
}
