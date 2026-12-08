import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import {
  AnthropicVisionClient,
  buildToolDefinition,
  custoUsd,
  extrair,
  ExtracaoError,
  RecordedVisionClient,
  SYSTEM_PROMPT,
  TOOL_NAME,
} from '../../packages/core/src/index.js';
import { gravacao } from '../fixtures/llm/index.js';

const IMG = [{ data: Buffer.from('fake'), mediaType: 'image/jpeg' as const }];

describe('tool definition gerada do Zod', () => {
  const tool = buildToolDefinition();
  const schema = tool.input_schema as {
    properties: Record<string, { properties?: Record<string, unknown>; items?: { required?: string[] } }>;
    required: string[];
    additionalProperties: boolean;
  };

  it('tem nome, sem $schema e rejeita campos extras', () => {
    expect(tool.name).toBe(TOOL_NAME);
    expect(schema).not.toHaveProperty('$schema');
    expect(schema.additionalProperties).toBe(false);
  });

  it('espelha os campos do DocumentoSchema', () => {
    expect(Object.keys(schema.properties).sort()).toEqual(
      ['camposIncertos', 'chaveAcesso', 'desconto', 'emissao', 'emitente', 'formaPagamento', 'itens', 'subtotal', 'tipo', 'total'].sort(),
    );
    expect(schema.required).toEqual(expect.arrayContaining(['tipo', 'emitente', 'emissao', 'itens', 'subtotal', 'total']));
    expect(schema.required).not.toContain('chaveAcesso');
    expect(schema.properties.itens!.items!.required).toEqual(['descricao', 'quantidade', 'valorUnitario', 'valorTotal']);
  });

  it('system prompt é estável (cacheável) e cita a tool', () => {
    expect(SYSTEM_PROMPT).toContain(TOOL_NAME);
    expect(SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/);
  });
});

describe('extrair', () => {
  it('resposta válida na primeira tentativa', async () => {
    const client = new RecordedVisionClient([gravacao('cupom-ok')]);
    const r = await extrair(client, IMG);
    expect(r.tentativas).toBe(1);
    expect(r.extracao.total).toBe(42.21);
    expect(r.modelo).toBe('claude-opus-5');
    expect(r.custoUsd).toBeGreaterThan(0);
    expect(client.chamadas[0]!.turnos[0]).toMatchObject({ role: 'user', imagens: IMG });
  });

  it('o schema não pega aritmética: total errado passa na extração (é papel da consistência)', async () => {
    const r = await extrair(new RecordedVisionClient([gravacao('cupom-total-errado')]), IMG);
    expect(r.extracao.total).toBe(47.21);
  });

  it('schema inválido → devolve erros ao modelo e aceita a correção', async () => {
    const client = new RecordedVisionClient([gravacao('schema-invalido'), gravacao('cupom-ok')]);
    const r = await extrair(client, IMG);
    expect(r.tentativas).toBe(2);
    const turnos = client.chamadas[1]!.turnos;
    expect(turnos[1]).toMatchObject({ role: 'assistant', toolUseId: 'toolu_03' });
    expect(turnos[2]).toMatchObject({ role: 'tool_result', toolUseId: 'toolu_03', isError: true });
    const feedback = (turnos[2] as { texto: string }).texto;
    expect(feedback).toContain('itens[0].quantidade');
    expect(feedback).toContain('observacao');
    // custo soma as duas chamadas
    expect(r.uso.inputTokens).toBe(3700);
  });

  it('falha persistente lança ExtracaoError com detalhes e custo', async () => {
    const client = new RecordedVisionClient([gravacao('schema-invalido'), gravacao('schema-invalido')]);
    const err = await extrair(client, IMG).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtracaoError);
    const d = (err as ExtracaoError).detalhes;
    expect(d.tentativas).toBe(2);
    expect(d.erros.length).toBeGreaterThan(0);
    expect(d.custoUsd).toBeGreaterThan(0);
  });

  it('modelo responde em texto → pede de novo; se insistir, falha', async () => {
    const recuperou = await extrair(new RecordedVisionClient([gravacao('recusa'), gravacao('cupom-ok')]), IMG);
    expect(recuperou.tentativas).toBe(2);

    const err = await extrair(new RecordedVisionClient([gravacao('recusa')]), IMG, { maxTentativas: 1 }).catch((e: unknown) => e);
    expect((err as ExtracaoError).detalhes.erros[0]).toMatch(/não chamou a ferramenta/);
  });

  it('multipágina menciona o número de páginas', async () => {
    const client = new RecordedVisionClient([gravacao('cupom-ok')]);
    await extrair(client, [...IMG, ...IMG]);
    expect(client.chamadas[0]!.turnos[0]).toMatchObject({ texto: expect.stringContaining('2 páginas') });
  });

  it('RecordedVisionClient sem gravação restante falha alto', async () => {
    await expect(new RecordedVisionClient([]).chamar({ system: '', tool: buildToolDefinition(), turnos: [] })).rejects.toThrow(
      /sem resposta gravada/,
    );
  });
});

describe('custoUsd', () => {
  it('calcula por modelo, com cache', () => {
    expect(custoUsd('claude-opus-5', { inputTokens: 1_000_000, outputTokens: 0 })).toBe(5);
    expect(custoUsd('claude-sonnet-5', { inputTokens: 0, outputTokens: 1_000_000 })).toBe(10);
    expect(custoUsd('claude-opus-5', { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 })).toBe(0.5 + 6.25);
  });
  it('modelo desconhecido usa preço do padrão', () => {
    expect(custoUsd('outro', { inputTokens: 1_000_000, outputTokens: 0 })).toBe(5);
  });
});

describe('AnthropicVisionClient (SDK mockado)', () => {
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: null };

  function fake(response: object) {
    const create = vi.fn().mockResolvedValue(response);
    return { sdk: { messages: { create } } as unknown as Anthropic, create };
  }

  it('monta a requisição (imagem base64, cache no system, tool) e lê tool_use', async () => {
    const { sdk, create } = fake({
      model: 'claude-opus-5',
      stop_reason: 'tool_use',
      usage,
      content: [{ type: 'tool_use', id: 'toolu_x', name: TOOL_NAME, input: { a: 1 } }],
    });
    const client = new AnthropicVisionClient(sdk, 'claude-opus-5');
    const r = await client.chamar({
      system: 'S',
      tool: buildToolDefinition(),
      turnos: [
        { role: 'user', imagens: IMG, texto: 'extraia' },
        { role: 'assistant', toolUseId: 'toolu_0', input: {} },
        { role: 'tool_result', toolUseId: 'toolu_0', texto: 'erro', isError: true },
      ],
    });
    expect(r).toMatchObject({ tipo: 'tool_use', toolUseId: 'toolu_x', input: { a: 1 }, uso: { inputTokens: 10, cacheReadTokens: 3, cacheWriteTokens: 0 } });

    const req = create.mock.calls[0]![0];
    expect(req.model).toBe('claude-opus-5');
    expect(req.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(req.tools[0].name).toBe(TOOL_NAME);
    expect(req.messages[0].content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from('fake').toString('base64') },
    });
    expect(req.messages[1].content[0]).toMatchObject({ type: 'tool_use', id: 'toolu_0' });
    expect(req.messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'toolu_0', is_error: true });
  });

  it('sem tool_use → sem_tool com o texto e o motivo', async () => {
    const { sdk } = fake({
      model: 'claude-opus-5',
      stop_reason: 'refusal',
      usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: 'text', text: 'não' }],
    });
    const r = await new AnthropicVisionClient(sdk, 'claude-opus-5').chamar({ system: '', tool: buildToolDefinition(), turnos: [] });
    expect(r).toMatchObject({ tipo: 'sem_tool', texto: 'não', motivo: 'refusal' });
  });
});
