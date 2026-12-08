import sharp from 'sharp';

/**
 * Recorta bordas uniformes (mesa, fundo escuro) ao redor do documento.
 * Se o recorte não achar borda, devolve a imagem intacta.
 */
export async function recortarBordas(img: Buffer, threshold = 30): Promise<Buffer> {
  try {
    return await sharp(img).trim({ threshold }).toBuffer();
  } catch {
    // versões antigas do sharp lançam quando a imagem inteira é "borda"
    return img;
  }
}
