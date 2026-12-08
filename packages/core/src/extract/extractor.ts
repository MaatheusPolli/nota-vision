import type { ImagemEntrada, LlmVisionClient, Turno, Uso } from '../ports/llm-vision.js';
import { parseExtracao, type Extracao } from '../schema/documento.js';
import { custoUsd, somarUso } from './custo.js';
import { SYSTEM_PROMPT } from './prompts/system.js';
import { buildToolDefinition } from './tool-definition.js';

export interface ExtracaoResultado {
  extracao: Extracao;
  tentativas: number;
  uso: Uso;
  custoUsd: number;
  modelo: string;
}

export class ExtracaoError extends Error {
  constructor(
    message: string,
    readonly detalhes: { tentativas: number; erros: string[]; uso: Uso; custoUsd: number; ultimaResposta?: unknown },
  ) {
    super(message);
  }
}

const TOOL = buildToolDefinition();

/**
 * Imagens → Extracao validada pelo Zod. Se a resposta violar o schema, devolve os erros
 * ao modelo como tool_result e tenta de novo. Nunca devolve "quase JSON".
 */
export async function extrair(
  client: LlmVisionClient,
  imagens: ImagemEntrada[],
  opts: { maxTentativas?: number } = {},
): Promise<ExtracaoResultado> {
  const maxTentativas = opts.maxTentativas ?? 2;
  const texto =
    imagens.length > 1
      ? `Extraia os dados deste documento (${imagens.length} páginas, em ordem).`
      : 'Extraia os dados deste documento.';
  const turnos: Turno[] = [{ role: 'user', imagens, texto }];
  let uso: Uso = { inputTokens: 0, outputTokens: 0 };
  let modelo = '';
  let erros: string[] = [];
  let ultima: unknown;

  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    const resp = await client.chamar({ system: SYSTEM_PROMPT, tool: TOOL, turnos });
    uso = somarUso(uso, resp.uso);
    modelo = resp.modelo;

    if (resp.tipo === 'sem_tool') {
      erros = [`modelo não chamou a ferramenta (${resp.motivo})`];
      ultima = resp.texto;
      // recusa ou texto livre: não há tool_use para responder; repete o pedido de forma explícita
      turnos.push({ role: 'user', texto: 'Responda somente chamando a ferramenta registrar_documento.' });
      continue;
    }

    ultima = resp.input;
    const parsed = parseExtracao(resp.input);
    if (parsed.ok) {
      return { extracao: parsed.data, tentativas: tentativa, uso, custoUsd: custoUsd(modelo, uso), modelo };
    }
    erros = parsed.errors;
    turnos.push(
      { role: 'assistant', toolUseId: resp.toolUseId, input: resp.input },
      {
        role: 'tool_result',
        toolUseId: resp.toolUseId,
        isError: true,
        texto: `A chamada não passou na validação do schema:\n- ${erros.join('\n- ')}\nChame a ferramenta novamente com os campos corrigidos.`,
      },
    );
  }

  throw new ExtracaoError(`extração inválida após ${maxTentativas} tentativas`, {
    tentativas: maxTentativas,
    erros,
    uso,
    custoUsd: custoUsd(modelo, uso),
    ultimaResposta: ultima,
  });
}
