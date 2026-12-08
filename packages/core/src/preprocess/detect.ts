export type TipoArquivo = 'jpeg' | 'png' | 'heic' | 'pdf';

export const TAMANHO_MAXIMO = 10 * 1024 * 1024;

export class ArquivoInvalidoError extends Error {}

/** Detecta o tipo pelos magic bytes — não confia em extensão nem em Content-Type. */
export function detectarTipo(buf: Buffer): TipoArquivo | undefined {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  // ISO-BMFF: [tamanho(4)] "ftyp" [brand(4)]
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('latin1');
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }
  return undefined;
}

export function validarArquivo(buf: Buffer): TipoArquivo {
  if (buf.length === 0) throw new ArquivoInvalidoError('arquivo vazio');
  if (buf.length > TAMANHO_MAXIMO) {
    throw new ArquivoInvalidoError(`arquivo com ${(buf.length / 1024 / 1024).toFixed(1)} MB excede o limite de 10 MB`);
  }
  const tipo = detectarTipo(buf);
  if (!tipo) throw new ArquivoInvalidoError('formato não suportado (aceitos: JPG, PNG, HEIC, PDF)');
  return tipo;
}
