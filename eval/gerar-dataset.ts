/**
 * Gera o dataset sintético: gabaritos (JSON) + imagens renderizadas + respostas SIMULADAS do modelo.
 * Nada aqui vem de documento real (dados pessoais ficam fora do repositório).
 *
 * As respostas simuladas injetam erros típicos de leitura de cupom com frequência fixa (seed),
 * para exercitar o pipeline na CI sem chamar o LLM. Números reais de acurácia vêm de
 * `pnpm eval --real`, que substitui as simuladas por respostas gravadas do Claude.
 *
 * Uso: pnpm eval:dataset
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dvChaveAcesso, type Documento, type Extracao, type RespostaLlm } from '../packages/core/src/index.js';
import type { ItemDataset } from './dataset-tipos.js';
import { renderCupom } from './sintetico.js';

const DIR = new URL('./dataset/', import.meta.url);
const N_DOCUMENTOS = 30;

/** PRNG determinístico (mulberry32) — o dataset é reprodutível. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LOJAS = [
  'MERCADO BOM PRECO LTDA', 'PADARIA PAO DOURADO', 'FARMACIA SAUDE TOTAL', 'POSTO CAMINHO CERTO',
  'RESTAURANTE SABOR CASEIRO', 'PAPELARIA ESCOLAR ABC', 'HORTIFRUTI VERDE VIDA', 'LOJA DE UTILIDADES CASA',
];
const PRODUTOS: [string, number, boolean][] = [
  ['ARROZ TIPO 1 5KG', 27.9, false], ['FEIJAO CARIOCA 1KG', 8.49, false], ['BANANA PRATA KG', 6.99, true],
  ['LEITE INTEGRAL 1L', 4.19, false], ['CAFE TORRADO 500G', 18.49, false], ['PAO FRANCES KG', 16.9, true],
  ['MANTEIGA 200G', 12.5, false], ['DIPIRONA 500MG 10CP', 8.99, false], ['CADERNO 96 FLS', 14.9, false],
  ['GASOLINA COMUM L', 5.89, true], ['REFEICAO SELF SERVICE KG', 69.9, true], ['TOMATE ITALIANO KG', 7.49, true],
  ['DETERGENTE 500ML', 2.79, false], ['SABONETE 90G', 1.99, false], ['AGUA MINERAL 1,5L', 3.5, false],
];
const PAGAMENTOS = ['PIX', 'DINHEIRO', 'CARTAO CREDITO', 'CARTAO DEBITO'];

function cnpjValido(r: () => number): string {
  const base = Array.from({ length: 8 }, () => Math.floor(r() * 10)).join('') + '0001';
  const dv = (b: string) => {
    let p = 2, s = 0;
    for (let i = b.length - 1; i >= 0; i--) { s += Number(b[i]) * p; p = p === 9 ? 2 : p + 1; }
    const m = s % 11;
    return m < 2 ? 0 : 11 - m;
  };
  const d1 = dv(base);
  const c = base + d1 + dv(base + d1);
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

function gerarGabarito(i: number, r: () => number): Documento {
  const recibo = i % 10 === 9;
  const cnpj = cnpjValido(r);
  const dia = 1 + Math.floor(r() * 27);
  const mes = 1 + Math.floor(r() * 9);
  const hh = String(7 + Math.floor(r() * 14)).padStart(2, '0');
  const mm = String(Math.floor(r() * 60)).padStart(2, '0');
  const emissao = `2024-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}T${hh}:${mm}:00-03:00`;
  const nItens = recibo ? 1 : 1 + Math.floor(r() * 7);
  const itens = Array.from({ length: nItens }, () => {
    const [descricao, preco, granel] = PRODUTOS[Math.floor(r() * PRODUTOS.length)]!;
    const quantidade = granel ? Math.round((0.2 + r() * 2.5) * 1000) / 1000 : 1 + Math.floor(r() * 3);
    return { descricao, quantidade, valorUnitario: preco, valorTotal: r2(quantidade * preco) };
  });
  const subtotal = r2(itens.reduce((a, it) => a + it.valorTotal, 0));
  const desconto = r() < 0.3 ? r2(subtotal * 0.05) : 0;
  const aamm = `24${String(mes).padStart(2, '0')}`;
  const chaveBase = `35${aamm}${cnpj.replace(/\D/g, '')}65001${String(i + 1).padStart(9, '0')}1${String(Math.floor(r() * 1e8)).padStart(8, '0')}`;
  return {
    tipo: recibo ? 'recibo' : 'cupom',
    emitente: { nome: LOJAS[Math.floor(r() * LOJAS.length)]!, cnpj },
    emissao,
    itens,
    subtotal,
    desconto,
    total: r2(subtotal - desconto),
    formaPagamento: PAGAMENTOS[Math.floor(r() * PAGAMENTOS.length)],
    chaveAcesso: recibo ? undefined : chaveBase + dvChaveAcesso(chaveBase),
  };
}

type Erro = { nome: string; aplicar: (e: Extracao, r: () => number) => void };

/** Erros típicos de leitura de cupom térmico. Cada um tem uma regra que o pega — ou não. */
const ERROS: Erro[] = [
  { nome: 'total com um dígito mal lido (+5,00)', aplicar: (e) => void (e.total = r2(e.total + 5)) },
  { nome: 'valor de item mal lido', aplicar: (e, r) => { const it = e.itens[Math.floor(r() * e.itens.length)]!; it.valorTotal = r2(it.valorTotal + 1); } },
  { nome: 'CNPJ com dígito trocado', aplicar: (e) => { const c = e.emitente.cnpj!; e.emitente.cnpj = c.slice(0, 3) + ((Number(c[3]) + 1) % 10) + c.slice(4); } },
  { nome: 'dia e mês invertidos (data ainda válida)', aplicar: (e) => { const [y, m, d] = e.emissao.slice(0, 10).split('-'); if (Number(d) <= 12) e.emissao = `${y}-${d}-${m}${e.emissao.slice(10)}`; } },
  { nome: 'descrição com erro de OCR', aplicar: (e) => { const it = e.itens[0]!; it.descricao = it.descricao.replace(/O/g, '0'); } },
  { nome: 'item omitido', aplicar: (e) => { if (e.itens.length > 1) e.itens.pop(); } },
  { nome: 'campo ilegível, modelo declara incerteza', aplicar: (e) => void e.camposIncertos.push('formaPagamento') },
  { nome: 'chave de acesso com dígito faltando lido como 0', aplicar: (e) => { if (e.chaveAcesso) e.chaveAcesso = e.chaveAcesso.slice(0, 20) + '0' + e.chaveAcesso.slice(21); } },
];

function simularResposta(gab: Documento, i: number, r: () => number): { resposta: RespostaLlm; erros: string[] } {
  const e: Extracao = { ...structuredClone(gab), camposIncertos: [] };
  const erros: string[] = [];
  // ~45% dos documentos recebem 1 erro, e ~10% recebem mais um.
  let nErros = r() < 0.45 ? 1 : 0;
  if (r() < 0.1) nErros++;
  for (let k = 0; k < nErros; k++) {
    const erro = ERROS[Math.floor(r() * ERROS.length)]!;
    const antes = JSON.stringify(e);
    erro.aplicar(e, r);
    if (JSON.stringify(e) !== antes) erros.push(erro.nome);
  }
  return {
    erros,
    resposta: {
      tipo: 'tool_use',
      toolUseId: `toolu_sim_${i}`,
      input: e,
      modelo: 'simulado',
      uso: { inputTokens: 1600 + e.itens.length * 40, outputTokens: 250 + e.itens.length * 45, cacheReadTokens: 1300 },
    },
  };
}


async function main() {
  mkdirSync(new URL('./imagens/', DIR), { recursive: true });
  mkdirSync(new URL('./respostas-simuladas/', DIR), { recursive: true });
  const r = rng(20240915);
  const itens: ItemDataset[] = [];
  for (let i = 0; i < N_DOCUMENTOS; i++) {
    const id = `doc-${String(i + 1).padStart(3, '0')}`;
    const gabarito = gerarGabarito(i, r);
    const img = await renderCupom(gabarito, { ruido: i % 3 === 0, rotacao: i % 7 === 3 ? 90 : 0 });
    writeFileSync(new URL(`./imagens/${id}.jpg`, DIR), img);
    const { resposta, erros } = simularResposta(gabarito, i, r);
    writeFileSync(new URL(`./respostas-simuladas/${id}.json`, DIR), JSON.stringify(resposta, null, 2) + '\n');
    itens.push({ id, imagem: `imagens/${id}.jpg`, gabarito, errosSimulados: erros });
  }
  writeFileSync(new URL('./gabarito.json', DIR), JSON.stringify(itens, null, 2) + '\n');
  console.log(`dataset: ${itens.length} documentos em eval/dataset/`);
}

await main();
