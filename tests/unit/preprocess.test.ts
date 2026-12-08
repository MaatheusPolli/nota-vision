import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  ArquivoInvalidoError,
  ajustarContraste,
  corrigirRotacao,
  detectarTipo,
  LADO_MAXIMO,
  pdfParaImagens,
  preprocessar,
  recortarBordas,
  validarArquivo,
} from '../../packages/core/src/preprocess/index.js';
import { gerarPdf } from '../fixtures/gerar-pdf.js';

const dims = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  return [m.width, m.height];
};

/** "Cupom" branco 200×600 com texto simulado, sobre fundo escuro opcional. */
async function cupom({ w = 200, h = 600, borda = 0 } = {}): Promise<Buffer> {
  const faixas = Buffer.from(
    `<svg width="${w}" height="${h}"><rect width="100%" height="100%" fill="#eee"/>` +
      Array.from({ length: 10 }, (_, i) => `<rect x="10" y="${20 + i * 50}" width="${w - 40}" height="8" fill="#555"/>`).join('') +
      '</svg>',
  );
  const papel = await sharp(faixas).png().toBuffer();
  if (!borda) return papel;
  return sharp({ create: { width: w + 2 * borda, height: h + 2 * borda, channels: 3, background: '#202020' } })
    .composite([{ input: papel, left: borda, top: borda }])
    .png()
    .toBuffer();
}

describe('detecção e validação de arquivo', () => {
  it('detecta tipos por magic bytes', async () => {
    expect(detectarTipo(await cupom())).toBe('png');
    expect(detectarTipo(await sharp(await cupom()).jpeg().toBuffer())).toBe('jpeg');
    expect(detectarTipo(gerarPdf(1))).toBe('pdf');
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(16)]);
    expect(detectarTipo(heic)).toBe('heic');
    expect(detectarTipo(Buffer.from('GIF89a'))).toBeUndefined();
  });

  it('rejeita vazio, grande demais e formato desconhecido', () => {
    expect(() => validarArquivo(Buffer.alloc(0))).toThrow(ArquivoInvalidoError);
    const grande = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(10 * 1024 * 1024)]);
    expect(() => validarArquivo(grande)).toThrow(/10 MB/);
    expect(() => validarArquivo(Buffer.from('GIF89a'))).toThrow(/não suportado/);
  });
});

describe('pré-processamento de imagem', () => {
  it('imagem com EXIF de 90° é corrigida (dimensões trocam)', async () => {
    const deitada = await sharp(await cupom()).rotate(-90).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await dims(deitada)).toEqual([600, 200]);
    expect(await dims(await corrigirRotacao(deitada))).toEqual([200, 600]);
  });

  it('forcarRetrato gira cupom em paisagem sem EXIF', async () => {
    const deitada = await sharp(await cupom()).rotate(90).png().toBuffer();
    expect(await dims(await corrigirRotacao(deitada))).toEqual([600, 200]);
    expect(await dims(await corrigirRotacao(deitada, { forcarRetrato: true }))).toEqual([200, 600]);
  });

  it('recorta a borda escura ao redor do cupom', async () => {
    const [w, h] = await dims(await recortarBordas(await cupom({ borda: 80 })));
    expect(w).toBeLessThanOrEqual(205);
    expect(h).toBeLessThanOrEqual(605);
  });

  it('imagem de cor sólida volta intacta', async () => {
    const solida = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#000' } }).png().toBuffer();
    expect(await dims(await recortarBordas(solida))).toEqual([50, 50]);
  });

  it('contraste: reduz ao lado máximo, gera JPEG em tons de cinza', async () => {
    const grande = await cupom({ w: 1000, h: 3000 });
    const out = await ajustarContraste(grande);
    const m = await sharp(out).metadata();
    expect(m.format).toBe('jpeg');
    expect(Math.max(m.width!, m.height!)).toBe(LADO_MAXIMO);
    expect(m.channels).toBe(1);
  });
});

describe('PDF', () => {
  it('PDF de 3 páginas vira 3 imagens', async () => {
    const imgs = await pdfParaImagens(gerarPdf(3));
    expect(imgs).toHaveLength(3);
    expect(await dims(imgs[0]!)).toEqual([1190, 1684]); // A4 a escala 2
  });

  it('preprocessar: pipeline completo para PDF e foto', async () => {
    const pdf = await preprocessar(gerarPdf(2));
    expect(pdf.tipo).toBe('pdf');
    expect(pdf.paginas.map((p) => p.numero)).toEqual([1, 2]);

    const foto = await preprocessar(await cupom({ borda: 40 }));
    expect(foto.tipo).toBe('png');
    expect(foto.paginas).toHaveLength(1);
    expect(foto.paginas[0]!.mediaType).toBe('image/jpeg');
  });
});
