import { importUnitSource } from './unitSourceImport';
import { practicalTaskFromSource } from './practicalTaskImport';
import { readAssessmentPage } from './assessmentPageText';

/** The structured workbook renderer supplies the editable layout. Read the
 * source PDF once; it does not need the separate AI page-layout conversion. */
export async function importAssessmentGuidePdf(file: File, title: string, onProgress?: (done: number, total: number) => void, unitId?: string) {
  if (!/\.pdf$/i.test(file.name) || file.type && file.type !== 'application/pdf') throw new Error('Choose an Assessment Instrument PDF.');
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('Choose a non-empty PDF up to 20 MB.');
  const source = await importUnitSource(file, onProgress, {readImagePage: (page, pageNumber) => readAssessmentPage(page, pageNumber, unitId)});
  return practicalTaskFromSource(source, file.name, title);
}
