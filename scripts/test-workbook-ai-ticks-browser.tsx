import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import handler from '../api/workbook-memo';
import { WorkbookTaskAnswer } from '../src/components/WorkbookTaskAnswer';
import '../src/styles.css';

const fixture = document.getElementById('fixture')!;
const root = createRoot(fixture);
const answer = 'Audit trails  record system activity.\nThey record users’ actions.\nAll attacks are impossible.';
const task = { id: 'task', task: 1, text: 'Explain audit trails.', marks: 6, modelAnswer: 'Audit trails record system activity and user actions.' };
const memo = { id: 'outcome', question: task.text, maxMarks: 6, tasks: [task], criteria: [{ id: 'criterion', taskId: 'task', text: task.modelAnswer, marks: 6 }] };
let apiCalls = 0;
let aiCalls = 0;
const storageKey = 'workbook-ai-ticks-fixture';
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }

// Exercise the actual API handler; mock only the upstream AI service.
Object.assign(globalThis, { process: { env: { OPENAI_API_KEY: 'test-only' } } });
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === '/api/workbook-memo') {
    apiCalls++;
    return handler(new Request('https://fixture.invalid/api/workbook-memo', init));
  }
  assert(url === 'https://api.openai.com/v1/responses', `Unexpected request: ${url}`);
  aiCalls++;
  return Response.json({ output_text: JSON.stringify({ results: [{
    id: 'outcome', awarded: 4, maxMarks: 6, feedback: 'Two correct concepts.', matchedCriteria: ['criterion'],
    correctSegments: ['Audit trails record system activity.', "They record users' actions.", 'Invented evidence not in the answer.'],
    incorrectSegments: ['All attacks are impossible.'],
  }] }) });
};
function Harness() {
  const [values, setValues] = useState<Record<string, string | boolean>>(() => JSON.parse(localStorage.getItem(storageKey) || JSON.stringify({ answer })));
  return <div className="generated-workbook"><div className="lw-document"><div className="lw-task-answer">
    <WorkbookTaskAnswer profile={{ id: 'test', name: 'Test', role: 'Learner', createdAt: '2026-01-01' }} outcomeId="outcome" task={task} memoItem={memo} valueKey="answer" markKey="mark" values={values} onChange={(key, value) => setValues(previous => {
      const next = { ...previous, [key]: value };
      localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    })} />
  </div></div></div>;
}
function verifyTicks() {
  const ticks = fixture.querySelectorAll<HTMLElement>('.workbook-concept-ticks');
  assert(ticks.length === 2, `Expected two credited concepts; received ${ticks.length}`);
  for (const tick of ticks) {
    assert(tick.querySelectorAll('svg path').length === 2, 'Each concept has two drawn ticks');
    assert(getComputedStyle(tick).color === 'rgb(16, 124, 16)', 'Ticks are green inside the workbook');
    assert(tick.getBoundingClientRect().width > 0, 'Ticks are visible');
  }
  assert(fixture.querySelector('.workbook-marked-answer')?.textContent === answer, 'Original answer is preserved');
  assert(!fixture.querySelector('.is-incorrect .workbook-concept-ticks'), 'Incorrect concept gets no ticks');
}
async function test() {
  localStorage.removeItem(storageKey);
  flushSync(() => root.render(<Harness />));
  fixture.querySelector<HTMLButtonElement>('.workbook-task-mark')!.click();
  for (let attempt = 0; attempt < 100 && !fixture.querySelector('.workbook-marked-answer'); attempt++) await new Promise(resolve => setTimeout(resolve, 20));
  verifyTicks();
  const saved = JSON.parse(String(JSON.parse(localStorage.getItem(storageKey)!).mark));
  assert(saved.correctSegments.length === 2, 'API retains valid excerpts and rejects invented evidence');
  assert(saved.correctSegments[0] === 'Audit trails  record system activity.', 'API restores original spacing');
  assert(apiCalls === 1 && aiCalls === 1, 'Check my answer traverses the actual AI marking handler');
  flushSync(() => root.render(null));
  flushSync(() => root.render(<Harness />));
  verifyTicks();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: AI button → API handler → stored result → two visible green ticks per correct concept → reopen.';
}
test().catch(error => {
  document.body.dataset.result = 'failed';
  document.getElementById('result')!.textContent = String(error);
});
