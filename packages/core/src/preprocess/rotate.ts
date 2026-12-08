import sharp from 'sharp';

export interface RotateOptions {
  /**
   * Cupons são mais altos que largos. Sem EXIF, uma imagem em paisagem quase sempre
   * é um cupom fotografado de lado; gira 90° para colocá-lo em retrato.
   * Não se aplica a NF-e/recibos A4 deitados, por isso é opcional.
   */
  forcarRetrato?: boolean;
}

/** Aplica a orientação EXIF (fotos de celular) e, opcionalmente, força retrato. */
export async function corrigirRotacao(img: Buffer, opts: RotateOptions = {}): Promise<Buffer> {
  const orientada = await sharp(img).rotate().toBuffer();
  if (!opts.forcarRetrato) return orientada;
  const { width = 0, height = 0 } = await sharp(orientada).metadata();
  return width > height ? sharp(orientada).rotate(90).toBuffer() : orientada;
}
