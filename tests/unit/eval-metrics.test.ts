import { describe, expect, it } from 'vitest';
import { agregar, compararDocumento, type ResultadoDoc } from '../../eval/metrics.js';
import { LIMIARES, renderRelatorio } from '../../eval/run-eval.js';
import { docValido } from '../fixtures/documentos.js';

const erradosEm = (c: ReturnType<typeof compararDocumento>) => c.filter((x) => !x.correto).map((x) => x.caminho);

describe('compararDocumento', () => {
  it('documento idêntico: tudo correto', () => {
    expect(erradosEm(compararDocumento(docValido(), docValido()))).toEqual([]);
  });

  it('tolera máscara de CNPJ, acentos/caixa em texto e fuso na data', () => {
    const e = docValido({
      emitente: { nome: 'mercado  exemplo ltda', cnpj: '11222333000181' },
      emissao: '2024-09-15T17:32:00Z',
    });
    expect(erradosEm(compararDocumento(docValido(), e))).toEqual([]);
  });

  it('detecta campo errado e marca se foi sinalizado', () => {
    const c = compararDocumento(docValido(), docValido({ total: 47.21 }), { total: 'low' });
    expect(c.find((x) => x.caminho === 'total')).toMatchObject({ correto: false, sinalizado: true });
  });

  it('item faltando: contagem e campos do item errados; contagem sinalizada via subtotal', () => {
    const e = docValido();
    e.itens.pop();
    const c = compararDocumento(docValido(), e, { subtotal: 'low' });
    expect(erradosEm(c)).toEqual(['itens', 'itens[2].descricao', 'itens[2].quantidade', 'itens[2].valorUnitario', 'itens[2].valorTotal']);
    expect(c.find((x) => x.caminho === 'itens')!.sinalizado).toBe(true);
  });

  it('campos opcionais ausentes em ambos são corretos; presença divergente é erro', () => {
    const g = docValido({ formaPagamento: undefined, chaveAcesso: undefined, emitente: { nome: 'X' } });
    expect(erradosEm(compararDocumento(g, g))).toEqual([]);
    expect(erradosEm(compararDocumento(g, { ...g, emitente: { nome: 'X', cnpj: '1' } }))).toEqual(['emitente.cnpj']);
    expect(erradosEm(compararDocumento(docValido(), { ...docValido(), emitente: { nome: 'Mercado Exemplo LTDA' } }))).toEqual(['emitente.cnpj']);
  });

  it('data inválida extraída é erro', () => {
    expect(erradosEm(compararDocumento(docValido(), docValido({ emissao: 'lixo' })))).toEqual(['emissao']);
  });

  it('extração ausente: todos os campos errados, porém sinalizados', () => {
    const c = compararDocumento(docValido(), undefined);
    expect(c.every((x) => !x.correto && x.sinalizado)).toBe(true);
  });
});

describe('agregar', () => {
  const doc = (id: string, errado: boolean, sinalizado: boolean, revisao: boolean): ResultadoDoc => ({
    id,
    foiParaRevisao: revisao,
    custoUsd: 0.02,
    duracaoMs: 100,
    comparacoes: [
      { campo: 'total', caminho: 'total', correto: !errado, sinalizado },
      { campo: 'tipo', caminho: 'tipo', correto: true, sinalizado: false },
    ],
  });

  it('calcula acurácia, revisão, detecção e erro silencioso', () => {
    const r = agregar([
      doc('a', false, false, false), // perfeito
      doc('b', true, true, true), // erro pego
      doc('c', true, false, false), // erro silencioso
      doc('d', false, false, true), // falso positivo (revisão sem erro)
    ]);
    expect(r.documentos).toBe(4);
    expect(r.acuraciaCampos).toBe(6 / 8);
    expect(r.documentosPerfeitos).toBe(2);
    expect(r.taxaRevisao).toBe(0.5);
    expect(r.deteccaoDeErros).toBe(0.5);
    expect(r.documentosComErroSilencioso).toBe(1);
    expect(r.porCampo.total).toMatchObject({ total: 4, corretos: 2, errosSinalizados: 1, errosSilenciosos: 1 });
    expect(r.porCampo['itens[].descricao'].acuracia).toBe(1);
    expect(r.custoMedioUsd).toBeCloseTo(0.02);
    expect(r.duracaoP95Ms).toBe(100);
  });

  it('erro em doc que foi para revisão conta como pego mesmo sem o campo estar low', () => {
    expect(agregar([doc('x', true, false, true)]).deteccaoDeErros).toBe(1);
  });

  it('conjunto vazio', () => {
    expect(agregar([])).toMatchObject({ documentos: 0, acuraciaCampos: 1, taxaRevisao: 0, deteccaoDeErros: 1, taxaErroSilencioso: 0 });
  });

  it('relatório: aviso de simulação e veredito', () => {
    const r = agregar([doc('a', false, false, false)]);
    const md = renderRelatorio(r, 'simulada', 'simulado');
    expect(md).toContain('Respostas simuladas');
    expect(md).toContain('✅ dentro dos limiares');
    expect(md).toContain('Nenhum erro silencioso');
    const ruim = renderRelatorio(agregar([doc('c', true, false, false)]), 'real', 'claude-opus-5');
    expect(ruim).toContain('`claude-opus-5`');
    expect(ruim).toContain('❌');
    expect(ruim).toContain('Erros silenciosos apareceram em: `total`');
    expect(LIMIARES.acuraciaCampos).toBeGreaterThan(0.5);
  });
});
