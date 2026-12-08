import type { LlmVisionClient, RespostaLlm, ToolDefinition, Turno } from '../ports/llm-vision.js';

/**
 * Cliente que reproduz respostas gravadas, em ordem. Usado em testes e na CI:
 * nenhuma chamada real ao LLM. Registra as requisições recebidas para asserções.
 */
export class RecordedVisionClient implements LlmVisionClient {
  readonly chamadas: { system: string; tool: ToolDefinition; turnos: Turno[] }[] = [];
  private i = 0;

  constructor(private readonly respostas: RespostaLlm[]) {}

  async chamar(req: { system: string; tool: ToolDefinition; turnos: Turno[] }): Promise<RespostaLlm> {
    this.chamadas.push({ ...req, turnos: [...req.turnos] });
    const r = this.respostas[this.i++];
    if (!r) throw new Error(`RecordedVisionClient: sem resposta gravada para a chamada ${this.i}`);
    return r;
  }
}
