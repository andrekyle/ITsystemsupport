import { authenticatedApiFetch } from './authenticatedApiFetch';
import { inductionPdfCover, inductionImageCover } from './inductionCover';
import { INDUCTION_CHECKLIST_ITEMS } from './inductionChecklist';

export interface InductionScan { index: number; warning?: string }

/** Classification sees only the top half of page 1; never filenames or other pages. */
export async function scanInductionDocument(file: File): Promise<InductionScan> {
  try {
    let image: string;
    if (/\.pdf$/i.test(file.name)) image = await inductionPdfCover(file);
    else if (/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) image = await inductionImageCover(file);
    else return { index: -1, warning: 'Only PDFs and images support the half-page check. Assign this file manually.' };
    const response = await authenticatedApiFetch('/api/classify-induction-document', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({ image }),
    });
    if (!response.ok) throw new Error('Document classification is unavailable.');
    const result = await response.json();
    if (!Number.isInteger(result.index) || result.index < -1 || result.index >= INDUCTION_CHECKLIST_ITEMS.length) throw new Error('Invalid category.');
    return { index: result.index };
  } catch {
    return { index: -1, warning: 'The top half of page 1 could not be identified. Assign this file manually.' };
  }
}
