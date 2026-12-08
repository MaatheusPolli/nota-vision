import { normalizeCnpj, type ConfidenceMap, type Documento } from '../packages/core/src/index.js';

/** Campos avaliados. Campos de item são agregados como "itens[].x". */
export const CAMPOS = [
  'tipo', 'emitente.nome', 'emitente.cnpj', 'emissao', 'formaPagamento', 'chaveAcesso',
  'subtotal', 'desconto', 'total', 'itens.quantidadeDeItens',
  'itens[].descricao', 'itens[].quantidade', 'itens[].valorUnitario', 'itens[].valorTotal',
] as const;
export type Campo = (typeof CAMPOS)[number];

export interface ComparacaoCampo {
  /** Caminho concreto (ex.: "itens[2].valorTotal") — o mesmo usado na confiança. */
  caminho: string;
  campo: Campo;
  correto: boolean;
  /** O pipeline marcou este campo como `low` (vai para revisão)? */
  sinalizado: boolean;
}

const norm = (s?: string) => (s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim().toUpperCase();
const numIgual = (a?: number, b?: number) => a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 0.005);
const cnpjIgual = (a?: string, b?: string) => (a === undefined ? b === undefined : b !== undefined && normalizeCnpj(a) === normalizeCnpj(b));
/** Compara até o minuto, respeitando fuso. */
const dataIgual = (a: string, b: string) => {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return Number.isFinite(ta) && Number.isFinite(tb) && Math.floor(ta / 60000) === Math.floor(tb / 60000);
};

export function compararDocumento(gabarito: Documento, extraido: Documento | undefined, conf: ConfidenceMap = {}): ComparacaoCampo[] {
  const out: ComparacaoCampo[] = [];
  const add = (campo: Campo, caminho: string, correto: boolean) =>
    out.push({ campo, caminho, correto, sinalizado: conf[caminho] === 'low' });

  if (!extraido) {
    // Extração falhou: tudo conta como errado e (corretamente) não automatizado.
    for (const c of CAMPOS) out.push({ campo: c, caminho: c, correto: false, sinalizado: true });
    return out;
  }
  const g = gabarito;
  const e = extraido;
  add('tipo', 'tipo', g.tipo === e.tipo);
  add('emitente.nome', 'emitente.nome', norm(g.emitente.nome) === norm(e.emitente.nome));
  add('emitente.cnpj', 'emitente.cnpj', cnpjIgual(g.emitente.cnpj, e.emitente.cnpj));
  add('emissao', 'emissao', dataIgual(g.emissao, e.emissao));
  add('formaPagamento', 'formaPagamento', norm(g.formaPagamento) === norm(e.formaPagamento));
  add('chaveAcesso', 'chaveAcesso', (g.chaveAcesso ?? '') === (e.chaveAcesso ?? ''));
  add('subtotal', 'subtotal', numIgual(g.subtotal, e.subtotal));
  add('desconto', 'desconto', numIgual(g.desconto, e.desconto));
  add('total', 'total', numIgual(g.total, e.total));
  // Contagem de itens: sinalizada se a soma não fechou (é a regra que denuncia item faltando/sobrando).
  out.push({
    campo: 'itens.quantidadeDeItens',
    caminho: 'itens',
    correto: g.itens.length === e.itens.length,
    sinalizado: conf.subtotal === 'low',
  });
  g.itens.forEach((gi, i) => {
    const ei = e.itens[i];
    const p = `itens[${i}]`;
    add('itens[].descricao', `${p}.descricao`, !!ei && norm(gi.descricao) === norm(ei.descricao));
    add('itens[].quantidade', `${p}.quantidade`, !!ei && numIgual(gi.quantidade, ei.quantidade));
    add('itens[].valorUnitario', `${p}.valorUnitario`, !!ei && numIgual(gi.valorUnitario, ei.valorUnitario));
    add('itens[].valorTotal', `${p}.valorTotal`, !!ei && numIgual(gi.valorTotal, ei.valorTotal));
  });
  return out;
}

export interface ResultadoDoc {
  id: string;
  comparacoes: ComparacaoCampo[];
  foiParaRevisao: boolean;
  custoUsd: number;
  duracaoMs: number;
}

export interface Relatorio {
  documentos: number;
  porCampo: Record<Campo, { total: number; corretos: number; acuracia: number; errosSinalizados: number; errosSilenciosos: number }>;
  acuraciaCampos: number;
  documentosPerfeitos: number;
  taxaRevisao: number;
  /** Campos errados que foram para revisão ÷ campos errados. */
  deteccaoDeErros: number;
  /** Documentos que saíram como `pronto` com pelo menos um campo errado — o pior caso. */
  documentosComErroSilencioso: number;
  taxaErroSilencioso: number;
  custoMedioUsd: number;
  duracaoMediaMs: number;
  duracaoP95Ms: number;
}

export function agregar(resultados: ResultadoDoc[]): Relatorio {
  const porCampo = Object.fromEntries(
    CAMPOS.map((c) => [c, { total: 0, corretos: 0, acuracia: 0, errosSinalizados: 0, errosSilenciosos: 0 }]),
  ) as Relatorio['porCampo'];
  let total = 0;
  let corretos = 0;
  let errados = 0;
  let errosPegos = 0;
  for (const r of resultados) {
    for (const c of r.comparacoes) {
      const m = porCampo[c.campo];
      m.total++;
      total++;
      if (c.correto) {
        m.corretos++;
        corretos++;
      } else {
        errados++;
        // Um erro é "pego" se o campo foi sinalizado OU o documento inteiro foi para revisão humana.
        if (c.sinalizado || r.foiParaRevisao) {
          m.errosSinalizados++;
          errosPegos++;
        } else m.errosSilenciosos++;
      }
    }
  }
  for (const m of Object.values(porCampo)) m.acuracia = m.total ? m.corretos / m.total : 1;

  const n = resultados.length;
  const silenciosos = resultados.filter((r) => !r.foiParaRevisao && r.comparacoes.some((c) => !c.correto)).length;
  const duracoes = resultados.map((r) => r.duracaoMs).sort((a, b) => a - b);
  return {
    documentos: n,
    porCampo,
    acuraciaCampos: total ? corretos / total : 1,
    documentosPerfeitos: resultados.filter((r) => r.comparacoes.every((c) => c.correto)).length,
    taxaRevisao: n ? resultados.filter((r) => r.foiParaRevisao).length / n : 0,
    deteccaoDeErros: errados ? errosPegos / errados : 1,
    documentosComErroSilencioso: silenciosos,
    taxaErroSilencioso: n ? silenciosos / n : 0,
    custoMedioUsd: n ? resultados.reduce((a, r) => a + r.custoUsd, 0) / n : 0,
    duracaoMediaMs: n ? duracoes.reduce((a, d) => a + d, 0) / n : 0,
    duracaoP95Ms: n ? duracoes[Math.min(n - 1, Math.ceil(n * 0.95) - 1)]! : 0,
  };
}
