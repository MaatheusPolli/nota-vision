import sharp from 'sharp';
import type { Documento } from '../packages/core/src/index.js';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n2 = (v: number) => v.toFixed(2).replace('.', ',');
const qtd = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(3).replace('.', ','));

function dataBr(iso: string): string {
  const [d, t = ''] = iso.split('T');
  const [y, m, dd] = d!.split('-');
  return `${dd}/${m}/${y} ${t.slice(0, 8)}`;
}

/**
 * Renderiza um cupom fiscal sintético (layout de NFC-e em bobina de 80 mm) a partir do gabarito.
 * `totalImpresso` permite imprimir um total diferente do gabarito (erro de impressão/leitura simulado).
 */
export async function renderCupom(
  doc: Documento,
  opts: { totalImpresso?: number; rotacao?: number; ruido?: boolean } = {},
): Promise<Buffer> {
  const W = 420;
  const linhas: string[] = [];
  let y = 30;
  const txt = (s: string, o: { x?: number; anchor?: string; bold?: boolean; size?: number } = {}) => {
    linhas.push(
      `<text x="${o.x ?? 16}" y="${y}" font-family="Courier New, monospace" font-size="${o.size ?? 13}" ${o.bold ? 'font-weight="bold"' : ''} text-anchor="${o.anchor ?? 'start'}">${esc(s)}</text>`,
    );
  };
  const nl = (h = 18) => (y += h);
  const sep = () => (txt('-'.repeat(50), { size: 11 }), nl());

  txt(doc.emitente.nome, { x: W / 2, anchor: 'middle', bold: true, size: 15 }); nl();
  if (doc.emitente.cnpj) (txt(`CNPJ: ${doc.emitente.cnpj}`, { x: W / 2, anchor: 'middle' }), nl());
  txt('RUA DAS FLORES, 123 - CENTRO - SAO PAULO/SP', { x: W / 2, anchor: 'middle', size: 11 }); nl(22);
  sep();
  txt(doc.tipo === 'recibo' ? 'RECIBO' : 'DOCUMENTO AUXILIAR DA NOTA FISCAL', { x: W / 2, anchor: 'middle', bold: true, size: 12 }); nl();
  if (doc.tipo !== 'recibo') (txt('DE CONSUMIDOR ELETRONICA', { x: W / 2, anchor: 'middle', bold: true, size: 12 }), nl());
  sep();
  txt('# DESCRICAO           QTD  VL UNIT   VL TOTAL', { size: 12, bold: true }); nl();
  doc.itens.forEach((it, i) => {
    txt(`${String(i + 1).padStart(3, '0')} ${it.descricao}`.slice(0, 44), { size: 12 }); nl(16);
    txt(`${qtd(it.quantidade)} UN X ${n2(it.valorUnitario)}`, { x: 120, size: 12 });
    txt(n2(it.valorTotal), { x: W - 16, anchor: 'end', size: 12 }); nl();
  });
  sep();
  const linhaValor = (rot: string, v: number, bold = false) => {
    txt(rot, { bold });
    txt(n2(v), { x: W - 16, anchor: 'end', bold }); nl();
  };
  txt(`QTD. TOTAL DE ITENS`); txt(String(doc.itens.length), { x: W - 16, anchor: 'end' }); nl();
  linhaValor('VALOR TOTAL R$', doc.subtotal);
  if (doc.desconto) linhaValor('DESCONTO R$', doc.desconto);
  linhaValor('VALOR A PAGAR R$', opts.totalImpresso ?? doc.total, true);
  if (doc.formaPagamento) (txt('FORMA PAGAMENTO'), txt(doc.formaPagamento, { x: W - 16, anchor: 'end' }), nl());
  sep();
  txt(`EMISSAO: ${dataBr(doc.emissao)}`, { size: 12 }); nl(22);
  if (doc.chaveAcesso) {
    txt('CHAVE DE ACESSO', { x: W / 2, anchor: 'middle', bold: true, size: 12 }); nl();
    txt(doc.chaveAcesso.replace(/(\d{4})/g, '$1 ').trim(), { x: W / 2, anchor: 'middle', size: 11 }); nl();
  }
  nl(10);
  txt('OBRIGADO PELA PREFERENCIA', { x: W / 2, anchor: 'middle', size: 11 }); nl(24);

  const H = y;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fbfaf5"/>${linhas.join('')}</svg>`;
  let img = sharp(Buffer.from(svg)).flatten({ background: '#fbfaf5' });
  if (opts.ruido) img = img.blur(0.6).modulate({ brightness: 0.96 });
  // "Foto" sobre mesa escura, para exercitar o recorte
  const papel = await img.png().toBuffer();
  let foto = sharp({ create: { width: W + 120, height: H + 120, channels: 3, background: '#3a3a3a' } })
    .composite([{ input: papel, left: 60, top: 60 }])
    .jpeg({ quality: 90 });
  if (opts.rotacao) foto = sharp(await foto.toBuffer()).rotate(opts.rotacao, { background: '#3a3a3a' }).jpeg({ quality: 90 });
  return foto.toBuffer();
}
