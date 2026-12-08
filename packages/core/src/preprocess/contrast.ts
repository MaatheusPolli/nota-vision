import sharp from 'sharp';

/** Lado maior recomendado para visão do Claude: acima disso a imagem é reduzida de qualquer forma. */
export const LADO_MAXIMO = 1568;

/**
 * Tons de cinza + normalização de histograma (papel térmico desbotado) + leve nitidez,
 * reduzindo ao tamanho útil para o modelo. Sai em JPEG para economizar tokens de upload.
 */
export async function ajustarContraste(img: Buffer): Promise<Buffer> {
  return sharp(img)
    .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .normalise()
    .sharpen({ sigma: 0.8 })
    .toColourspace('b-w')
    .jpeg({ quality: 88 })
    .toBuffer();
}
