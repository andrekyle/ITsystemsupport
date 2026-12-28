import { PDFDocument, rgb } from 'pdf-lib';
import { inductionPdfCover, inductionImageCover } from '../src/lib/inductionCover';

function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
async function checkBlueCrop(data: string, label: string) {
  const image = await createImageBitmap(await (await fetch(data)).blob());
  try {
    assert(image.width === 400 && image.height === 400, `${label}: only half the first page is returned`);
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0);
    for (const y of [2, 200, 397]) {
      const pixel = context.getImageData(200, y, 1, 1).data;
      assert(pixel[2] > 240 && pixel[0] < 15 && pixel[1] < 15, `${label}: lower-half or later-page pixels must never enter the crop`);
    }
  } finally { image.close(); }
}
async function test() {
  const pdf = await PDFDocument.create();
  const first = pdf.addPage([200, 400]);
  first.drawRectangle({ x: 0, y: 200, width: 200, height: 200, color: rgb(0, 0, 1) });
  first.drawRectangle({ x: 0, y: 0, width: 200, height: 200, color: rgb(1, 0, 0) });
  pdf.addPage([200, 400]).drawRectangle({ x: 0, y: 0, width: 200, height: 400, color: rgb(0, 1, 0) });
  const requestFrame = window.requestAnimationFrame;
  window.requestAnimationFrame = () => { throw new Error('Background scanning must not depend on animation frames'); };
  try {
    await checkBlueCrop(await inductionPdfCover(new File([await pdf.save()], 'two-pages.pdf', { type: 'application/pdf' })), 'Background PDF');
  } finally { window.requestAnimationFrame = requestFrame; }
  const source = document.createElement('canvas'); source.width = 200; source.height = 400;
  const context = source.getContext('2d')!;
  context.fillStyle = 'blue'; context.fillRect(0, 0, 200, 200);
  context.fillStyle = 'red'; context.fillRect(0, 200, 200, 200);
  const blob = await new Promise<Blob>(resolve => source.toBlob(blob => resolve(blob!), 'image/png'));
  await checkBlueCrop(await inductionImageCover(new File([blob], 'scan.png', { type: 'image/png' })), 'Image');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: PDF and image classification crops contain only the top half of page 1.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error?.stack || error); });
