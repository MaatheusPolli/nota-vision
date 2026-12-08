import { createCanvas, DOMMatrix, Path2D } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// pdfjs usa as classes globais do DOM; em Node, fornecemos as do @napi-rs/canvas.
const g = globalThis as Record<string, unknown>;
g.Path2D = Path2D;
g.DOMMatrix = DOMMatrix;

export const MAX_PAGINAS = 10;

/** Renderiza cada página do PDF como PNG. `escala` 2 ≈ 144 dpi, suficiente para texto de DANFE. */
export async function pdfParaImagens(pdf: Buffer, escala = 2): Promise<Buffer[]> {
  const doc = await getDocument({
    data: new Uint8Array(pdf),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  try {
    const total = Math.min(doc.numPages, MAX_PAGINAS);
    const imagens: Buffer[] = [];
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: escala });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({
        canvasContext: ctx as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise;
      imagens.push(canvas.toBuffer('image/png'));
      page.cleanup();
    }
    return imagens;
  } finally {
    await doc.destroy();
  }
}
