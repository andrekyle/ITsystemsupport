import type { PracticalTaskDocument } from "../types";
import { rebuildCoursePdf, unitPdfFromImport } from "./coursePdfRebuildAgent";
import { extractFormDocument } from "./formImport";

export { unitPdfFromImport };

/** Reading guides preserve the supplied pages without AI HTML conversion. */
export async function importLearnerGuidePdf(file: File, onProgress?: (done: number, total: number) => void): Promise<PracticalTaskDocument> {
  if (!/\.pdf$/i.test(file.name) || file.type && file.type !== "application/pdf") throw new Error("Choose a PDF document.");
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Choose a non-empty PDF under 20 MB.");
  return unitPdfFromImport(await extractFormDocument(file, undefined, { preservePdf: true, onProgress }), "Learner Guide");
}

/** Backwards-compatible entry point. All course PDFs now pass through the agent. */
export async function importUnitPdf(file: File, title: string, onProgress?: (done: number, total: number) => void, onReadProgress?: (done: number, total: number) => void): Promise<PracticalTaskDocument> {
  return (await rebuildCoursePdf(file, title, onProgress, onReadProgress)).document;
}
