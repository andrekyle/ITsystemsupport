import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import handler from '../api/workbook-memo';
import { WorkbookTaskAnswer } from '../src/components/WorkbookTaskAnswer';
import { rememberUnitPack } from '../src/lib/unitStorage';
import { builtUnitKey } from '../src/lib/builtUnits';
import '../src/styles.css';

const fixture = document.getElementById('fixture')!;
const root = createRoot(fixture);
const answer = 'Different Values\nCompetition\nMisunderstandings\nFighting';
const storageKey = '9533-guide-ticks-regression';
const task = { id: 'question-4', task: 4, text: 'List reasons why conflict occurs in workplace?', marks: 0 };
let modelInput: any;
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw Error(message); }
Object.assign(globalThis, { process: { env: { OPENAI_API_KEY: 'fixture-only' } } });
globalThis.fetch = async (input, init) => {
  if (String(input) === '/api/workbook-memo') return handler(new Request('https://fixture.invalid/api/workbook-memo', init));
  assert(String(input) === 'https://api.openai.com/v1/responses', 'Only the upstream model is mocked');
  modelInput = JSON.parse(String(init?.body));
  return Response.json({ output_text: JSON.stringify({ results: [{ id: 'so1', awarded: 0, maxMarks: 0,
    feedback: 'Different values, competition and misunderstandings are supported. Fighting is an outcome rather than a cause.',
    matchedCriteria: [],
    // A summarised quotation used to discard all three correct entries.
    correctSegments: ['different values, competition and misunderstandings'], incorrectSegments: ['fighting'],
    lineChecks: [{ line: 1, classification: 'correct' }, { line: 2, classification: 'correct' },
      { line: 3, classification: 'correct' }, { line: 4, classification: 'incorrect' },
      { line: 999, classification: 'correct' }],
  }] }) });
};
function Harness() {
  const [values, setValues] = useState<Record<string, string | boolean>>(() => JSON.parse(localStorage.getItem(storageKey) ?? JSON.stringify({ answer })));
  return <div className="lw-document"><div className="lw-task-answer"><WorkbookTaskAnswer
    unitId="9533" profile={{ id: 'learner', name: 'Learner', role: 'Learner', createdAt: '2026-12-10' }}
    outcomeId="so1" task={task} valueKey="answer" markKey="mark" values={values}
    onChange={(key, value) => setValues(previous => {
      const next = { ...previous, [key]: value }; localStorage.setItem(storageKey, JSON.stringify(next)); return next;
    })} /></div></div>;
}
function verify() {
  const concepts = [...fixture.querySelectorAll<HTMLElement>('mark.is-correct')];
  assert(concepts.map(concept => concept.textContent).join('|') === 'Different Values|Competition|Misunderstandings', 'All three accepted learner entries are marked');
  assert(fixture.querySelector('mark.is-incorrect')?.textContent === 'Fighting', 'Fighting remains red');
  assert(fixture.querySelectorAll('.workbook-concept-ticks').length === 3, 'Each accepted entry has green ticks');
  for (const ticks of fixture.querySelectorAll<HTMLElement>('.workbook-concept-ticks')) {
    assert(getComputedStyle(ticks).color === 'rgb(16, 124, 16)', 'Concept ticks are visibly green');
    assert(ticks.querySelectorAll('svg').length === 2, 'Each accepted entry has two drawn ticks');
    assert(ticks.getBoundingClientRect().width > 0, 'Ticks are visible');
  }
  assert(!fixture.querySelector('.is-incorrect .workbook-concept-ticks'), 'Incorrect answers receive no green ticks');
  assert(fixture.querySelector('.workbook-marked-answer')?.textContent === answer, 'Learner wording and line breaks are preserved');
  assert(fixture.querySelector('.workbook-answer-ticks'), 'Answer-level green ticks are also visible');
  assert(!fixture.querySelector('.workbook-task-score')?.textContent?.includes('0/0'), 'An unscored check is not displayed as a score');
}
async function test() {
  localStorage.removeItem(storageKey);
  rememberUnitPack(builtUnitKey('9533'), JSON.stringify({ revision: '9533-guide', source: '', files: {}, content: {
    lesson: [], exercises: [], assignments: [], quiz: [], learnerGuide: { title: 'Learner Guide', sections: [],
      sourceText: 'Reasons for workplace conflict include different values, competition and misunderstandings. Fighting can result from conflict.' },
  } }));
  flushSync(() => root.render(<Harness />));
  fixture.querySelector<HTMLButtonElement>('.workbook-task-mark')!.click();
  for (let i = 0; i < 100 && !fixture.querySelector('.workbook-marked-answer'); i++) await new Promise(resolve => setTimeout(resolve, 20));
  verify();
  const payload = modelInput.input.flatMap((entry: any) => entry.content).filter((entry: any) => entry.type === 'input_text')
    .map((entry: any) => { try { return JSON.parse(entry.text); } catch { return null; } }).find((entry: any) => entry?.learner_answers);
  assert(payload.learner_answers[0].lines.length === 4 && payload.learner_answers[0].lines[0].text === 'Different Values', 'Model receives numbered original answer lines without the question mixed in');
  const saved = JSON.parse(JSON.parse(localStorage.getItem(storageKey)!).mark);
  assert(saved.correctSegments.length === 3 && saved.incorrectSegments[0] === 'Fighting', 'Canonical line classifications persist');
  flushSync(() => root.render(null)); flushSync(() => root.render(<Harness />));
  verify();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Exact 9533 screenshot answer, actual check handler, three green-ticked entries, Fighting red, original wording, no false score, and reopening saved results.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = error.stack; });
