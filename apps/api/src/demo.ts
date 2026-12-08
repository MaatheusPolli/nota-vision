/**
 * Modo demonstração: API em memória com um LLM FALSO que devolve respostas pré-definidas,
 * semeada com cupons sintéticos. Serve para ver/gravar a UI sem chave de API e sem custo.
 * Uploads feitos pela UI recebem uma das respostas de exemplo, em rodízio.
 */
import {
  dvChaveAcesso,
  MemoryStorage,
  type Extracao,
  type LlmVisionClient,
  type RespostaLlm,
} from '@nota-vision/core';
import { renderCupom } from '../../../eval/sintetico.js';
import { buildApp } from './app.js';
import { MemoryDocumentosRepo } from './repo/documentos-repo.js';
import { DocumentosService } from './service.js';

const chave = (cnpj: string, aamm: string) => {
  const base = `35${aamm}${cnpj}65001000001234100001234`;
  return base + dvChaveAcesso(base);
};

const EXEMPLOS: { extracao: Extracao; totalImpresso?: number }[] = [
  {
    extracao: {
      tipo: 'cupom',
      emitente: { nome: 'MERCADO BOM PRECO LTDA', cnpj: '11.222.333/0001-81' },
      emissao: '2024-09-15T14:32:00-03:00',
      itens: [
        { descricao: 'ARROZ TIPO 1 5KG', quantidade: 1, valorUnitario: 27.9, valorTotal: 27.9 },
        { descricao: 'BANANA PRATA KG', quantidade: 0.535, valorUnitario: 6.99, valorTotal: 3.74 },
        { descricao: 'LEITE INTEGRAL 1L', quantidade: 3, valorUnitario: 4.19, valorTotal: 12.57 },
        { descricao: 'CAFE TORRADO 500G', quantidade: 1, valorUnitario: 18.49, valorTotal: 18.49 },
      ],
      subtotal: 62.7,
      desconto: 2.7,
      total: 60,
      formaPagamento: 'PIX',
      chaveAcesso: chave('11222333000181', '2409'),
      camposIncertos: [],
    },
  },
  {
    // "o LLM extraiu tudo certo — menos o total"
    extracao: {
      tipo: 'cupom',
      emitente: { nome: 'PADARIA PAO DOURADO', cnpj: '00.000.007/0001-03' },
      emissao: '2024-09-20T08:05:00-03:00',
      itens: [
        { descricao: 'PAO FRANCES KG', quantidade: 0.42, valorUnitario: 16.9, valorTotal: 7.1 },
        { descricao: 'MANTEIGA 200G', quantidade: 1, valorUnitario: 12.5, valorTotal: 12.5 },
        { descricao: 'SUCO LARANJA 1L', quantidade: 2, valorUnitario: 9.9, valorTotal: 19.8 },
      ],
      subtotal: 39.4,
      desconto: 0,
      total: 93.4,
      formaPagamento: 'CARTAO DEBITO',
      camposIncertos: [],
    },
  },
  {
    extracao: {
      tipo: 'cupom',
      emitente: { nome: 'FARMACIA SAUDE TOTAL', cnpj: '12.ABC.345/01DE-35' },
      emissao: '2024-09-28T19:47:00-03:00',
      itens: [
        { descricao: 'DIPIRONA 500MG 10CP', quantidade: 2, valorUnitario: 8.99, valorTotal: 17.98 },
        { descricao: 'PROTETOR SOLAR FPS50', quantidade: 1, valorUnitario: 59.9, valorTotal: 59.9 },
      ],
      subtotal: 77.88,
      desconto: 7.79,
      total: 70.09,
      formaPagamento: 'CARTAO CREDITO',
      camposIncertos: ['itens[1].descricao'],
    },
  },
];

class DemoLlm implements LlmVisionClient {
  private i = 0;
  async chamar(): Promise<RespostaLlm> {
    const ex = EXEMPLOS[this.i++ % EXEMPLOS.length]!;
    await new Promise((r) => setTimeout(r, 400));
    return {
      tipo: 'tool_use',
      toolUseId: `toolu_demo_${this.i}`,
      input: ex.extracao,
      uso: { inputTokens: 1900 + this.i * 7, outputTokens: 450, cacheReadTokens: 1300 },
      modelo: 'claude-opus-5',
    };
  }
}

const repo = new MemoryDocumentosRepo();
const storage = new MemoryStorage();
const service = new DocumentosService({
  repo,
  storage,
  llm: new DemoLlm(),
  webhook: async () => {},
  retencaoDias: 30,
  agora: () => new Date('2024-10-01T12:00:00-03:00'),
});

for (const ex of EXEMPLOS) {
  const { camposIncertos: _c, ...doc } = ex.extracao;
  // A imagem mostra o total correto; o "modelo" do exemplo 2 leu errado.
  const img = await renderCupom({ ...doc, total: doc.subtotal - doc.desconto }, { ruido: true });
  const r = await service.receber(img);
  await service.aguardar(r.id);
}

const app = await buildApp({ service, repo, storage }, { logger: false });
await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });
console.log(`NotaVision DEMO (LLM falso) em http://127.0.0.1:${process.env.PORT ?? 3000}`);
