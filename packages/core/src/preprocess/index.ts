import convertHeic from 'heic-convert';
import { ajustarContraste } from './contrast.js';
import { recortarBordas } from './crop.js';
import { validarArquivo, type TipoArquivo } from './detect.js';
import { pdfParaImagens } from './pdf-to-images.js';
import { corrigirRotacao, type RotateOptions } from './rotate.js';

export interface Pagina {
  numero: number;
  imagem: Buffer;
  mediaType: 'image/jpeg';
}

export interface PreprocessResult {
  tipo: TipoArquivo;
  paginas: Pagina[];
}

async function heicParaJpeg(buf: Buffer): Promise<Buffer> {
  const out = await convertHeic({ buffer: buf, format: 'JPEG', quality: 0.92 });
  return Buffer.from(out);
}

/** Arquivo bruto → páginas prontas para o modelo (orientadas, recortadas, contrastadas). */
export async function preprocessar(arquivo: Buffer, opts: RotateOptions = {}): Promise<PreprocessResult> {
  const tipo = validarArquivo(arquivo);
  let brutas: Buffer[];
  if (tipo === 'pdf') brutas = await pdfParaImagens(arquivo);
  else if (tipo === 'heic') brutas = [await heicParaJpeg(arquivo)];
  else brutas = [arquivo];

  const paginas: Pagina[] = [];
  for (const [i, bruta] of brutas.entries()) {
    // PDF já nasce com orientação e margens corretas; só foto precisa de rotação/recorte.
    const base = tipo === 'pdf' ? bruta : await recortarBordas(await corrigirRotacao(bruta, opts));
    paginas.push({ numero: i + 1, imagem: await ajustarContraste(base), mediaType: 'image/jpeg' });
  }
  return { tipo, paginas };
}

export { ajustarContraste, LADO_MAXIMO } from './contrast.js';
export { recortarBordas } from './crop.js';
export { ArquivoInvalidoError, detectarTipo, TAMANHO_MAXIMO, validarArquivo, type TipoArquivo } from './detect.js';
export { MAX_PAGINAS, pdfParaImagens } from './pdf-to-images.js';
export { corrigirRotacao, type RotateOptions } from './rotate.js';
