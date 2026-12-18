import type { WorkbookSpec, WorkbookQuestion } from '../types';

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

/** Printed allocations can be in the question cell instead of a marks column. */
export function questionTextMarks(question: string): number | undefined {
  const allocations = [...question.matchAll(/(?:\(\s*(\d+(?:\.\d+)?)\s*(?:marks?|points?)?\s*\)|\[\s*(\d+(?:\.\d+)?)\s*(?:marks?|points?)?\s*\])(?=\s*(?:$|\r?\n|\d+(?:\.\d+)+\s*\S))/gim)];
  if (!allocations.length) return undefined;
  // A printed total repeats the sub-question allocations; do not count it twice.
  const total = allocations.find(match => /\btotal(?:\s+marks?)?\s*[:=]?\s*$/i.test(question.slice(0, match.index)));
  if (total) return Number(total[1] ?? total[2]);
  return allocations.reduce((sum, match) => sum + Number(match[1] ?? match[2]), 0);
}


/** The task label and total already have their own table columns. */
export function assessmentQuestionText(question: Pick<WorkbookQuestion, 'text' | 'task' | 'sourceLabel' | 'marks'>): string {
  let wording = question.text.trim();
  const label = (question.sourceLabel ?? String(question.task)).trim()
    .replace(/^(?:question|task)\s*/i, '').replace(/[.:\s]+$/, '').replace(/^(\d+)\)$/, '$1');
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (escapedLabel) wording = wording.replace(new RegExp(`^(?:(?:question|task)\\s+)?${escapedLabel}(?:[.):]\\s+|\\s+)(?=\\S)`, 'i'), '');
  const allocation = /\s*(?:\(\s*(\d+(?:\.\d+)?)\s*(?:marks?|points?)?\s*\)|\[\s*(\d+(?:\.\d+)?)\s*(?:marks?|points?)?\s*\])\s*$/i.exec(wording);
  if (allocation && Number(allocation[1] ?? allocation[2]) === question.marks) {
    wording = wording.slice(0, allocation.index).replace(/(?:^|\n)\s*Total(?:\s+marks?)?\s*[:=]?\s*$/i, '').trimEnd();
  }
  return wording;
}

/** Validate before review or publication; IDs and answer keys are deterministic
 * even when the PDF restarts task numbering under each specific outcome. */
export function parseAssessmentWorkbook(value: unknown, options: { requireSummativeMarks?: boolean; assessmentSection?: 'summative' } = {}): { workbook: WorkbookSpec; renumberedTasks: number } {
  if (!object(value) || !text(value.title) || !Array.isArray(value.outcomes) || !value.outcomes.length) throw new Error('No assessment activities were extracted. Retry generation using the official assessment PDF.');
  const used = new Set<number>();
  let next = 1;
  let renumberedTasks = 0;
  const outcomes = value.outcomes.map((outcome, index) => {
    if (!object(outcome) || !text(outcome.title) || !Number.isInteger(outcome.specificOutcome) || Number(outcome.specificOutcome) < 1 || !Array.isArray(outcome.learningOutcomes) || !outcome.learningOutcomes.every(text) || !Array.isArray(outcome.questions) || !outcome.questions.length) throw new Error('An extracted outcome is incomplete. Retry generation before publishing.');
    const id = `outcome-${index + 1}`;
    return {
      assessmentSection: options.assessmentSection ?? (outcome.assessmentSection === 'summative' ? 'summative' as const : outcome.assessmentSection === 'formative' ? 'formative' as const : undefined),
      id, title: outcome.title, specificOutcome: Number(outcome.specificOutcome), learningOutcomes: outcome.learningOutcomes as string[],
      questions: outcome.questions.map((question, questionIndex) => {
        if (!object(question) || !text(question.text)) throw new Error('An extracted question or mark allocation is incomplete. Nothing was published.');
        const marks = question.marks === undefined || question.marks === null || question.marks === 0
          ? questionTextMarks(question.text) ?? question.marks : question.marks;
        if (typeof marks !== 'number' || !Number.isFinite(marks) || marks < 0) throw new Error('An extracted question or mark allocation is incomplete. Nothing was published.');
        const assessmentSection = options.assessmentSection ?? (question.assessmentSection === 'summative' ? 'summative' as const : question.assessmentSection === 'formative' ? 'formative' as const : undefined);
        if (options.requireSummativeMarks && (assessmentSection ?? outcome.assessmentSection) === 'summative' && marks <= 0) {
          throw new Error(`Summative ${text(question.sourceLabel) ? question.sourceLabel : `question ${questionIndex + 1}`} has no mark allocation. Check the PDF for marks in brackets beside the question or in the marks column, then retry generation. Nothing was published.`);
        }
        let task = Number(question.task);
        if (!Number.isInteger(task) || task < 1 || used.has(task)) { task = next; renumberedTasks++; }
        used.add(task);
        while (used.has(next)) next++;
        return { id: `${id}-task-${questionIndex + 1}`, task, text: assessmentQuestionText({text:question.text,task:Number(question.task),sourceLabel:text(question.sourceLabel)?question.sourceLabel:undefined,marks}), marks,
          sourceLabel: text(question.sourceLabel) ? question.sourceLabel : question.text.match(/^(?:Question|Task)\s+\d+(?:\.\d+)*/i)?.[0],
          sourceOrder: Number.isInteger(question.sourceOrder) && Number(question.sourceOrder) > 0 ? Number(question.sourceOrder) : undefined,
          assessmentSection };
      }),
    };
  });
  return { workbook: { title: value.title, outcomes }, renumberedTasks };
}

/** A repeated question number is valid in a different assessment section. */
export function assertSummativeCoverage(workbook: WorkbookSpec, source: string): void {
  const heading = /(?:^|\n)\s*SUMMATIVE\s+ASSESSMENT\b/i.exec(source);
  if (!heading) return;
  const required = [...source.slice(heading.index).matchAll(/^\s*Question\s+(\d+)\b/gim)];
  if (!required.length) return;
  const questions = workbook.outcomes.flatMap(outcome => outcome.questions.filter(q => (q.assessmentSection ?? outcome.assessmentSection) === 'summative'));
  const counts = new Map<string, number>();
  for (const match of required) counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  for (const [number, count] of counts) {
    const label = new RegExp(`(?:^|\\bQuestion\\s+)${number}\\b`, 'i');
    if (questions.filter(q => label.test(q.sourceLabel ?? '') || new RegExp(`\\bQuestion\\s+${number}\\b`, 'i').test(q.text)).length < count) {
      throw new Error(`Summative Question ${number} is missing from the extraction. Retry generation; nothing was published.`);
    }
  }
}
