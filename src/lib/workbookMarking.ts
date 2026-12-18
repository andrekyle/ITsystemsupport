import type { WorkbookMemoItem, WorkbookMemoTask } from "../store";

/** Remove rubric labels and redundant bullet dashes from model-answer display. */
export function formatWorkbookModelAnswer(answer: string = ""): string {
  return answer.replace(/^[\t ]*Criterion\s+\d+[\t ]*:[\t ]*/gim, "")
    .replace(/^[^\S\r\n]*(?:[-\u2010-\u2015\u2212\u2022*][^\S\r\n]+)+/gm, "");
}

/** Display legacy paragraphs as separate points while preserving saved text
 * and keeping deliberately labelled, multi-sentence points together. */
export function workbookModelAnswerPoints(answer: string = ""): string[] {
  return formatWorkbookModelAnswer(answer).split(/\r?\n+/).flatMap(line => {
    const text = line.trim().replace(/^\d+[.)]\s+/, "").replace(/\*\*([^*]+)\*\*/g, "$1");
    if (!text) return [];
    if (/^[^.!?\n]{1,80}\s[—–]\s/.test(text)) return [text];
    const points: string[] = [];
    let start = 0;
    const citationStart = /^\((?:Learner Guide|Source|Reference|pages?\b|pp?\.)/i;
    const citationEnd = /\((?:Learner Guide|Source|Reference|pages?\b|pp?\.)[^()]*\)$/i;
    // Split sentences, keeping abbreviations, decimals, URLs and references.
    for (const boundary of text.matchAll(/[.!?]["”’']?\s+(?=[A-Z(])|\)\s+(?=[A-Z])/g)) {
      const end = boundary.index! + boundary[0].trimEnd().length;
      const prefix = text.slice(0, end);
      const remainder = text.slice(boundary.index! + boundary[0].length);
      if ((prefix.match(/\(/g)?.length ?? 0) > (prefix.match(/\)/g)?.length ?? 0)) continue;
      if (/\b(?:e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|Prof|vs|Fig|No)\.$/i.test(prefix) || /\b[A-Z]\.$/.test(prefix)) continue;
      if (citationStart.test(remainder)) continue;
      if (boundary[0].startsWith(")") && !citationEnd.test(prefix)) continue;
      points.push(text.slice(start, end).trim());
      start = boundary.index! + boundary[0].length;
    }
    points.push(text.slice(start).trim());
    return points.filter(Boolean);
  });
}

/** Stable, non-sensitive fingerprint used to reuse a mark while the answer and
 * its exact rubric remain unchanged. This is not a security hash. */
export function workbookMarkFingerprint(answer: string, rubric: unknown): string {
  // Recheck older cached marks when the user requests AI marking again, so
  // results that lost their concept annotations can be replaced.
  const source = `segments-v4-line-checks\n${answer.trim()}\n${JSON.stringify(rubric)}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(36)}:${source.length}`;
}

/** Learner guidance must not reuse AI feedback, which can contain memo answers. */
export function learnerWorkbookFeedback(result: {
  awarded: number;
  maxMarks: number;
  scored?: boolean;
  incorrectSegments?: readonly string[];
}): string {
  if (result.scored === false) {
    return result.incorrectSegments?.length
      ? "Your answer has been checked against the learning material. Review the highlighted parts and revise them in your own words. No numerical score was assigned."
      : "Your answer has been checked against the learning material. Check that you have addressed every part of the question. No numerical score was assigned.";
  }
  if (result.awarded >= result.maxMarks) {
    return "Well done. You have met all the marking requirements.";
  }
  const progress = result.awarded > 0
    ? "You have met some of the marking requirements, but your response needs more work."
    : "Your response has not yet earned marks. Revisit the question and the relevant lesson.";
  const guidance = result.incorrectSegments?.length
    ? "Review the parts of your answer marked as incorrect, check your understanding against the lesson, and revise them in your own words."
    : "Check that you have addressed every part of the question and supported your points with clear explanations in your own words.";
  return `${progress} ${guidance} You can edit your answer and submit it for marking again.`;
}
/** Older memo imports may use different IDs for the same numbered question. */
export function resolveWorkbookTask(task: WorkbookMemoTask, memo?: WorkbookMemoItem) {
  const tasks = memo?.tasks ?? [];
  const numbered = tasks.filter(candidate => candidate.task === task.task);
  const wording = tasks.filter(candidate => candidate.text.trim().toLowerCase() === task.text.trim().toLowerCase());
  const resolved = tasks.find(candidate => candidate.id === task.id)
    ?? (wording.length === 1 ? wording[0] : undefined)
    ?? (numbered.length === 1 ? numbered[0] : undefined)
    ?? task;
  return { task: resolved, criteria: memo?.criteria.filter(criterion => criterion.taskId === resolved.id) ?? [] };
}
