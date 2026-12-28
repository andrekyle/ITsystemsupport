/** Crop coordinates always refer to the displayed page, including PDF rotation. */
export function inductionCoverSize(width: number, height: number, maxEdge = 1400) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height < 2) throw new Error('The document page could not be read.');
  const sourceHeight = Math.floor(height / 2);
  const scale = Math.min(2, maxEdge / Math.max(width, sourceHeight));
  return { sourceHeight, scale, width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(sourceHeight * scale)) };
}

/** Only page 1 is requested. The canvas clips rendering at its halfway point. */
export async function inductionPdfCover(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const original = page.getViewport({ scale: 1 });
    const crop = inductionCoverSize(original.width, original.height);
    const viewport = page.getViewport({ scale: crop.scale });
    const canvas = document.createElement('canvas');
    canvas.width = crop.width; canvas.height = crop.height;
    try {
      // PDF.js schedules display rendering with requestAnimationFrame, which
      // pauses in hidden tabs. This offscreen scan must keep uploads moving.
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport, intent: 'print' }).promise;
      return canvas.toDataURL('image/jpeg', .85);
    } finally { canvas.width = canvas.height = 0; page.cleanup(); }
  } finally { await task.destroy(); }
}

export async function inductionImageCover(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const crop = inductionCoverSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = crop.width; canvas.height = crop.height;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    // The source rectangle excludes the lower half of the image entirely.
    context.drawImage(bitmap, 0, 0, bitmap.width, crop.sourceHeight, 0, 0, crop.width, crop.height);
    return canvas.toDataURL('image/jpeg', .85);
  } finally { bitmap.close(); }
}
