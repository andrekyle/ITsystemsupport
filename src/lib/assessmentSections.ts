import type { WorkbookSpec, WorkbookOutcome, WorkbookQuestion } from '../types';

/** Keep printed question numbers while dropping SO/AC annotations from task labels. */
export function assessmentTaskLabel(question: WorkbookQuestion): string | number {
  const label = question.sourceLabel ?? question.task;
  const number = String(label).match(/\bquestion\s*(\d+)/i)?.[1];
  return number ? `Question ${number}` : label;
}

/** Keep answer and memo identifiers intact when displaying sections separately. */
export function assessmentOutcomeSections(workbook: WorkbookSpec): WorkbookOutcome[] {
  const groups: WorkbookOutcome[] = [];
  for (const section of ['formative', 'summative'] as const) {
    const entries = workbook.outcomes.flatMap(outcome => outcome.questions
      .filter(question => (question.assessmentSection ?? outcome.assessmentSection ?? 'formative') === section)
      .map(question => ({ outcome, question })));
    const hasSourceOrder = entries.every(({ question }) => Number.isInteger(question.sourceOrder) && question.sourceOrder! > 0);
    // Older imports have no source position. Only use printed labels when they
    // identify a unique sequence; repeated numbering belongs to separate groups.
    const labels = entries.map(({ question }) => question.sourceLabel?.match(/^(?:question\s*)?(\d+(?:\.\d+)*)(?=\s|$|[):])/i)?.[1]);
    if (hasSourceOrder) entries.sort((a, b) => a.question.sourceOrder! - b.question.sourceOrder!);
    else if (labels.every(Boolean) && new Set(labels).size === labels.length) {
      const numbers = new Map(entries.map((entry, index) => [entry.question, labels[index]!]));
      entries.sort((a, b) => numbers.get(a.question)!.localeCompare(numbers.get(b.question)!, 'en', { numeric: true }));
    }
    // Split an outcome when another outcome occurs between its questions.
    // Keep its original ID so answer and memo keys remain valid.
    let previous: WorkbookOutcome | undefined;
    for (const { outcome, question } of entries) {
      if (previous?.id === outcome.id) previous.questions.push(question);
      else {
        previous = { ...outcome, assessmentSection: section, questions: [question] };
        groups.push(previous);
      }
    }
  }
  return groups;
}

// Exact missing questions supplied by the user for 9533; no marks were supplied.
const conflictQuestions = [
  { number: 1, so: 1, text: 'Question 1 (SO 1, AC 1, AC 2, AC 3, AC 4)\nYou are required to demonstrate an understanding of different conflict situations in the workplace\ni. List the different conflict situations that occur in the workplace\nii. Identify the reasons causing these conflicts in the workplace.', match: /different conflict situations/i },
  { number: 2, so: 2, text: 'Question 2 (SO 2, AC 1, AC 2, AC 3, AC 4, AC 5)\nUsing the same environment, state and explain the difference between feelings and actual problem (contents).\nI. Identify the different behaviours of party’s involved in conflict.\nII. State how feelings are invoked of the parties involved in the conflict.\nIII. State the expected responses from either party.', match: /feelings and actual problem/i },
];

/** Repair this known incomplete import without deleting tasks or changing answer keys. */
export function restore9533Summative(workbook: WorkbookSpec): WorkbookSpec {
  const outcomes = workbook.outcomes.map(outcome => ({ ...outcome, questions: outcome.questions.map(question => ({ ...question })) }));
  let nextTask = Math.max(0, ...outcomes.flatMap(outcome => outcome.questions.map(q => q.task))) + 1;
  for (const original of conflictQuestions) {
    const existing = outcomes.flatMap(o => o.questions).find(q => q.assessmentSection === 'summative' && original.match.test(q.text))
      ?? outcomes.flatMap(o => o.questions).find(q => original.match.test(q.text) && (q.text.includes('You are required to demonstrate') || q.text.includes('Using the same environment')));
    if (existing) {
      existing.text = original.text; existing.assessmentSection = 'summative'; existing.sourceLabel = `Question ${original.number}`;
    } else {
      const question: WorkbookQuestion = { id: `summative-9533-question-${original.number}`, task: nextTask++, text: original.text, marks: 0, sourceLabel: `Question ${original.number}`, assessmentSection: 'summative' };
      // Use the existing outcome's memo and retain its answer namespace when available.
      let outcome = outcomes.find(o => o.specificOutcome === original.so);
      if (!outcome) { outcome = { id: `summative-9533-outcome-${original.so}`, specificOutcome: original.so, title: 'Summative assessment', learningOutcomes: [], questions: [] }; outcomes.push(outcome); }
      outcome.questions.push(question);
    }
  }
  for (const outcome of outcomes) for (const question of outcome.questions) {
    if (/using the system work environment.*question 1/i.test(question.text) && /conflict/i.test(question.text)) {
      question.assessmentSection = 'summative'; question.sourceLabel = 'Question 3';
    }
  }
  return { ...workbook, outcomes };
}
