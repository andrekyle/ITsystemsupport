import type { PracticalTaskDocument } from "../types";
import { rebuildCoursePdf, unitPdfFromImport } from "./coursePdfRebuildAgent";
import { extractFormDocument } from "./formImport";

export { unitPdfFromImport };

export const isPracticalTaskTitle = (title: string) => /\bpractical[\s_-]*tasks?\b/i.test(title);

/** Checklist forms need the exact source artwork, with editable fields over it. */
export async function importPracticalTaskPdf(file: File, title = "Practical Task", onProgress?: (done: number, total: number) => void): Promise<PracticalTaskDocument> {
  if (!/\.pdf$/i.test(file.name) || file.type && file.type !== "application/pdf") throw new Error("Choose a PDF document.");
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Choose a non-empty PDF under 20 MB.");
  return unitPdfFromImport(await extractFormDocument(file, undefined, { preservePdf: true, onProgress }), title);
}

/** Reading guides preserve the supplied pages without AI HTML conversion. */
export async function importLearnerGuidePdf(file: File, onProgress?: (done: number, total: number) => void): Promise<PracticalTaskDocument> {
  if (!/\.pdf$/i.test(file.name) || file.type && file.type !== "application/pdf") throw new Error("Choose a PDF document.");
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Choose a non-empty PDF under 20 MB.");
  return unitPdfFromImport(await extractFormDocument(file, undefined, { preservePdf: true, onProgress }), "Learner Guide");
}

/** Preserve practical forms; rebuild other documents through the HTML agent. */
export async function importUnitPdf(file: File, title: string, onProgress?: (done: number, total: number) => void, onReadProgress?: (done: number, total: number) => void): Promise<PracticalTaskDocument> {
  if (isPracticalTaskTitle(title)) return importPracticalTaskPdf(file, title, onReadProgress ?? onProgress);
  return (await rebuildCoursePdf(file, title, onProgress, onReadProgress)).document;
}
