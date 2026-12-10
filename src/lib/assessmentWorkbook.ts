import type { WorkbookSpec } from '../types';

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

/** Validate before review or publication; IDs and answer keys are deterministic
 * even when the PDF restarts task numbering under each specific outcome. */
export function parseAssessmentWorkbook(value: unknown): { workbook: WorkbookSpec; renumberedTasks: number } {
  if (!object(value) || !text(value.title) || !Array.isArray(value.outcomes) || !value.outcomes.length) throw new Error('No assessment activities were extracted. Retry generation using the official assessment PDF.');
  const used = new Set<number>();
  let next = 1;
  let renumberedTasks = 0;
  const outcomes = value.outcomes.map((outcome, index) => {
    if (!object(outcome) || !text(outcome.title) || !Number.isInteger(outcome.specificOutcome) || Number(outcome.specificOutcome) < 1 || !Array.isArray(outcome.learningOutcomes) || !outcome.learningOutcomes.every(text) || !Array.isArray(outcome.questions) || !outcome.questions.length) throw new Error('An extracted outcome is incomplete. Retry generation before publishing.');
    const id = `outcome-${index + 1}`;
    return {
      id, title: outcome.title, specificOutcome: Number(outcome.specificOutcome), learningOutcomes: outcome.learningOutcomes as string[],
      questions: outcome.questions.map((question, questionIndex) => {
        if (!object(question) || !text(question.text) || typeof question.marks !== 'number' || !Number.isFinite(question.marks) || question.marks < 0) throw new Error('An extracted question or mark allocation is incomplete. Nothing was published.');
        let task = Number(question.task);
        if (!Number.isInteger(task) || task < 1 || used.has(task)) { task = next; renumberedTasks++; }
        used.add(task);
        while (used.has(next)) next++;
        return { id: `${id}-task-${questionIndex + 1}`, task, text: question.text, marks: question.marks };
      }),
    };
  });
  return { workbook: { title: value.title, outcomes }, renumberedTasks };
}
