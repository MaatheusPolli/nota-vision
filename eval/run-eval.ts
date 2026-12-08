/**
 * Roda o dataset pelo pipeline completo (pré-processamento → extração → consistência → confiança)
 * e escreve report/eval.md.
 *
 *   pnpm eval               respostas SIMULADAS (CI; sem LLM, sem custo)
 *   pnpm eval --gravadas    respostas reais gravadas em eval/dataset/respostas-real/ (sem custo)
 *   pnpm eval --real        chama o Claude de verdade e grava as respostas (TEM CUSTO)
 *
 * Sai com código 1 se a qualidade ficar abaixo dos limiares.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  AnthropicVisionClient,
  processDocument,
  RecordedVisionClient,
  type LlmVisionClient,
  type RespostaLlm,
} from '../packages/core/src/index.js';
import type { ItemDataset } from './dataset-tipos.js';
import { agregar, CAMPOS, compararDocumento, type Relatorio, type ResultadoDoc } from './metrics.js';

const DIR = new URL('./dataset/', import.meta.url);
const RELATORIO = new URL('../report/eval.md', import.meta.url);
/** Data fixa: o dataset é de 2024; "hoje" real faria tudo virar DATA_ANTIGA daqui a alguns anos. */
const AGORA = new Date('2024-10-01T12:00:00-03:00');

export const LIMIARES = {
  /** Fração mínima de campos corretos. */
  acuraciaCampos: 0.9,
  /** Fração máxima de documentos que saem como `pronto` com erro. */
  taxaErroSilencioso: 0.1,
};

type Fonte = 'simulada' | 'gravada' | 'real';

/** Grava cada resposta do cliente real para reprodução posterior sem custo. */
class GravandoClient implements LlmVisionClient {
  readonly respostas: RespostaLlm[] = [];
  constructor(private readonly inner: LlmVisionClient) {}
  async chamar(req: Parameters<LlmVisionClient['chamar']>[0]) {
    const r = await this.inner.chamar(req);
    this.respostas.push(r);
    return r;
  }
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function renderRelatorio(r: Relatorio, fonte: Fonte, modelo: string): string {
  const aviso =
    fonte === 'simulada'
      ? `> ⚠️ **Respostas simuladas.** Este relatório foi gerado com respostas do modelo *simuladas* (gabarito + erros típicos injetados com seed fixa, ver \`eval/gerar-dataset.ts\`). Ele valida o pipeline e as métricas, **não** a acurácia do Claude. Para números reais: \`pnpm eval --real\` (tem custo) e, depois, \`pnpm eval --gravadas\`.\n`
      : `> Respostas reais do modelo \`${modelo}\`${fonte === 'gravada' ? ' (gravadas, reproduzidas sem custo)' : ''}.\n`;
  const linhas = CAMPOS.map((c) => {
    const m = r.porCampo[c];
    return `| \`${c}\` | ${m.total} | ${pct(m.acuracia)} | ${m.errosSinalizados} | ${m.errosSilenciosos} |`;
  });
  const ok = r.acuraciaCampos >= LIMIARES.acuraciaCampos && r.taxaErroSilencioso <= LIMIARES.taxaErroSilencioso;
  return `# Avaliação — NotaVision

${aviso}
Dataset: ${r.documentos} documentos sintéticos (\`eval/dataset/\`), processados pelo pipeline completo.

## Resumo

| Métrica | Valor | Limiar |
|---|---|---|
| Acurácia por campo (média) | **${pct(r.acuraciaCampos)}** | ≥ ${pct(LIMIARES.acuraciaCampos)} |
| Documentos 100% corretos | ${r.documentosPerfeitos}/${r.documentos} | |
| Taxa de revisão (docs com algum campo \`low\`) | **${pct(r.taxaRevisao)}** | |
| Erros detectados (foram para revisão) | **${pct(r.deteccaoDeErros)}** | |
| Docs \`pronto\` com erro silencioso | **${r.documentosComErroSilencioso}** (${pct(r.taxaErroSilencioso)}) | ≤ ${pct(LIMIARES.taxaErroSilencioso)} |
| Custo médio por documento${fonte === 'simulada' ? ' (estimado)' : ''} | US$ ${r.custoMedioUsd.toFixed(4)} | |
| Tempo por documento (média / p95)${fonte === 'simulada' ? ' — sem latência do LLM' : ''} | ${(r.duracaoMediaMs / 1000).toFixed(2)} s / ${(r.duracaoP95Ms / 1000).toFixed(2)} s | < 12 s |

**Resultado: ${ok ? '✅ dentro dos limiares' : '❌ abaixo dos limiares'}**

## Por campo

"Sinalizados" = campo errado que foi para revisão humana. "Silenciosos" = campo errado em documento que saiu como \`pronto\`.

| Campo | Ocorrências | Acurácia | Erros sinalizados | Erros silenciosos |
|---|---|---|---|---|
${linhas.join('\n')}

## Leitura

${leitura(r)}
`;
}

/** Campos que alguma regra de consistência verifica (ver validate/confidence.ts). */
const VERIFICADOS = new Set(['emitente.cnpj', 'emissao', 'chaveAcesso', 'subtotal', 'desconto', 'total', 'itens.quantidadeDeItens', 'itens[].valorTotal']);

function leitura(r: Relatorio): string {
  const soma = (pred: (c: string) => boolean, k: 'errosSinalizados' | 'errosSilenciosos') =>
    CAMPOS.filter(pred).reduce((a, c) => a + r.porCampo[c][k], 0);
  const verifSil = soma((c) => VERIFICADOS.has(c), 'errosSilenciosos');
  const verifSin = soma((c) => VERIFICADOS.has(c), 'errosSinalizados');
  const naoVerifSil = soma((c) => !VERIFICADOS.has(c), 'errosSilenciosos');
  const comSilencio = CAMPOS.filter((c) => r.porCampo[c].errosSilenciosos > 0).map((c) => `\`${c}\``);
  return [
    `- Campos com regra determinística (aritmética, dígitos verificadores, data): ${verifSin} erro(s) sinalizado(s), ${verifSil} silencioso(s).`,
    `- Campos sem regra própria (descrições, nome, forma de pagamento, quantidade e unitário dos itens): ${naoVerifSil} erro(s) silencioso(s). Nesses campos a confiança máxima é \`medium\` — o sistema diz que não conferiu.`,
    comSilencio.length
      ? `- Erros silenciosos apareceram em: ${comSilencio.join(', ')}.`
      : '- Nenhum erro silencioso neste conjunto.',
  ].join('\n');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const fonte: Fonte = args.has('--real') ? 'real' : args.has('--gravadas') ? 'gravada' : 'simulada';
  const dataset = JSON.parse(readFileSync(new URL('./gabarito.json', DIR), 'utf8')) as ItemDataset[];
  const dirRespostas = new URL(fonte === 'simulada' ? './respostas-simuladas/' : './respostas-real/', DIR);
  if (fonte === 'real') mkdirSync(dirRespostas, { recursive: true });
  const real = fonte === 'real' ? new AnthropicVisionClient() : undefined;

  const resultados: ResultadoDoc[] = [];
  let modelo = 'simulado';
  for (const item of dataset) {
    const arquivo = readFileSync(new URL(item.imagem, DIR));
    let llm: LlmVisionClient;
    let gravando: GravandoClient | undefined;
    if (real) {
      llm = gravando = new GravandoClient(real);
    } else {
      const f = new URL(`${item.id}.json`, dirRespostas);
      if (!existsSync(f)) throw new Error(`sem resposta ${fonte} para ${item.id} em ${f.pathname}`);
      const gravadas = JSON.parse(readFileSync(f, 'utf8'));
      llm = new RecordedVisionClient(Array.isArray(gravadas) ? gravadas : [gravadas]);
    }

    const r = await processDocument(arquivo, { llm, agora: () => AGORA });
    if (gravando) writeFileSync(new URL(`${item.id}.json`, dirRespostas), JSON.stringify(gravando.respostas, null, 2) + '\n');
    if (r.modelo) modelo = r.modelo;
    resultados.push({
      id: item.id,
      comparacoes: compararDocumento(item.gabarito, r.documento, r.confianca),
      foiParaRevisao: r.status !== 'pronto',
      custoUsd: r.custoUsd,
      duracaoMs: r.duracaoMs,
    });
    process.stdout.write('.');
  }
  console.log();

  const rel = agregar(resultados);
  mkdirSync(new URL('../report/', import.meta.url), { recursive: true });
  writeFileSync(RELATORIO, renderRelatorio(rel, fonte, modelo));
  console.log(
    `acurácia ${pct(rel.acuraciaCampos)} | revisão ${pct(rel.taxaRevisao)} | detecção ${pct(rel.deteccaoDeErros)} | silenciosos ${rel.documentosComErroSilencioso}/${rel.documentos} → report/eval.md`,
  );
  if (rel.acuraciaCampos < LIMIARES.acuraciaCampos || rel.taxaErroSilencioso > LIMIARES.taxaErroSilencioso) {
    console.error('❌ abaixo dos limiares');
    process.exit(1);
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('eval/run-eval.ts')) await main();
