import { authenticatedApiFetch } from './authenticatedApiFetch';
import { matchInductionDocument } from './inductionDocumentMatch';

export interface InductionScan { index: number; warning?: string }

function imageData(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/jpeg', .8);
}

/** Read locally where possible; image-only pages use the permission-checked reader. */
export async function scanInductionDocument(file: File): Promise<InductionScan> {
  let text = '';
  const images: string[] = [];
  try {
    if (/\.pdf$/i.test(file.name)) {
      const pdfjs = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
      try {
        const pdf = await task.promise;
        // Classification needs identifying headings, not a full transcription.
        for (let n = 1; n <= Math.min(pdf.numPages, 3); n++) {
          const page = await pdf.getPage(n);
          const content = await page.getTextContent();
          const pageText = content.items.map(item => 'str' in item ? item.str : '').join(' ');
          text += `${pageText}\n`;
          if (pageText.trim().length < 40) {
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(2, 1400 / Math.max(base.width, base.height)) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
            await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
            images.push(imageData(canvas));
            canvas.width = canvas.height = 0;
          }
          page.cleanup();
        }
      } finally { await task.destroy(); }
    } else if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(bitmap.width * scale); canvas.height = Math.ceil(bitmap.height * scale);
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        images.push(imageData(canvas));
      } finally { bitmap.close(); }
    } else if (/\.(docx|pptx)$/i.test(file.name)) {
      const { importUnitSource } = await import('./unitSourceImport');
      text = await importUnitSource(file);
    } else if (/\.(txt|md|csv)$/i.test(file.name)) {
      text = await file.slice(0, 100_000).text();
    } else {
      return { index: -1, warning: 'This format could not be scanned. Assign it manually.' };
    }
    const local = matchInductionDocument('', text);
    if (local >= 0 && !images.length) return { index: local };
    const response = await authenticatedApiFetch('/api/classify-induction-document', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({ filename: file.name, text: text.slice(0, 16000), images }),
    });
    if (!response.ok) throw new Error('Automatic document reading is unavailable.');
    const result = await response.json();
    if (!Number.isInteger(result.index) || result.index < -1 || result.index > 12) throw new Error('Invalid scan result.');
    return { index: result.index };
  } catch {
    // An unavailable reader must never prevent the original file being retained.
    return { index: text.trim() ? matchInductionDocument('', text) : -1,
      warning: 'Could not fully scan this document. Check its assignment.' };
  }
}
