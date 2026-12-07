import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { TemplateLearnerWorkbook } from '../src/components/TemplateLearnerWorkbook';
import { WORKBOOK_114076 } from '../src/data/workbook114076';
import { WORKBOOK_MEMO_114076 } from '../src/data/workbookMemo114076';
import { useProgress, loadProgress, flushProgress } from '../src/store';
import { persistUnitPack, storedUnitPacks } from '../src/lib/unitStorage';
import { installSync } from '../src/lib/sync';
import type { Profile } from '../src/types';
import '../src/styles.css';

const profile: Profile = { id: 'tick-persistence-regression', name: 'Test learner', role: 'Learner', createdAt: '2026-01-01' };
const fixture = document.getElementById('fixture')!;
const root = createRoot(fixture);
const answerKey = 'learner-workbook.outcome-1.activity-1.answer';
const markKey = 'learner-workbook.task-mark.activity-1';
const concepts = WORKBOOK_MEMO_114076.items[0].tasks![0].modelAnswer!.split('\n').slice(0, 4);
const answer = concepts.join('\n');
// Reproduces the live endpoint's response for the answer in the screenshot.
const result = { id: 'outcome-1', awarded: 5, maxMarks: 10, feedback: 'Correct planning steps, but the answer is incomplete.', matchedCriteria: [], correctSegments: concepts, incorrectSegments: [] };
let progress: ReturnType<typeof useProgress>;
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
async function waitFor(check: () => boolean, stage: string) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out: ${stage}; ready=${progress?.ready}; alerts=${fixture.querySelector('[role=alert]')?.textContent}; notices=${fixture.querySelector('.workbook-task-notice')?.textContent}`);
}
globalThis.fetch = async (url) => {
  assert(String(url) === '/api/workbook-memo', 'Only the marking request is expected');
  return Response.json({ results: [result] });
};
function Harness() {
  progress = useProgress(profile.id);
  if (!progress.ready) return <p>Loading saved progress</p>;
  return <TemplateLearnerWorkbook source114076 workbook={WORKBOOK_114076} unit={{ us: '114076', title: WORKBOOK_114076.title, nqf: 4, credits: 3, dates: '', time: '' }} profile={profile} memoItems={WORKBOOK_MEMO_114076.items} values={progress.state.units['114076']?.logbook ?? {}} onChange={(key, value) => progress.setLogbookField('114076', key, value)} onSave={() => flushProgress(profile.id)} />;
}
function verifyTicks() {
  const marked = fixture.querySelector('.workbook-marked-answer')!;
  assert(marked?.textContent === answer, 'The screenshot answer remains unchanged');
  const ticks = marked.querySelectorAll<HTMLElement>('.workbook-concept-ticks');
  assert(ticks.length === 4, `Expected four correct concepts with ticks after saving; got ${ticks.length}`);
  for (const tick of ticks) {
    assert(tick.querySelectorAll('svg path').length === 2, 'Exactly two ticks per concept');
    assert(getComputedStyle(tick).color === 'rgb(16, 124, 16)', 'Ticks are green');
    assert(tick.getBoundingClientRect().width > 0, 'Ticks are visible in the actual workbook layout');
  }
}
async function test() {
  installSync();
  await persistUnitPack(`itss.progress.${profile.id}`, JSON.stringify({ units: {} }));
  flushSync(() => root.render(<Harness />));
  await waitFor(() => progress.ready, 'hydrate');
  flushSync(() => progress.setLogbookField('114076', answerKey, answer));
  await waitFor(() => fixture.querySelector<HTMLTextAreaElement>('.workbook-task-response textarea')?.value === answer, 'answer hydration');
  fixture.querySelector<HTMLButtonElement>('.workbook-task-mark')!.click();
  await waitFor(() => !!fixture.querySelector('.workbook-marked-answer'), 'AI marking');
  verifyTicks();
  // Any later save runs storage compaction over existing marks, too.
  flushSync(() => progress.setLogbookField('114076', 'learner-workbook.name', 'Test learner'));
  verifyTicks();
  const generatedKey = 'built-workbook.task-mark.outcome-1.task-1';
  flushSync(() => progress.setLogbookFields('114050', { [generatedKey]: JSON.stringify(result), 'built-workbook.answer': answer }));
  const saved = loadProgress(profile.id);
  assert(JSON.parse(String(saved.units['114076'].logbook![markKey])).correctSegments.length === 4, 'Single-field saves retain concepts');
  assert(JSON.parse(String(saved.units['114050'].logbook![generatedKey])).correctSegments.length === 4, 'Batch saves retain concepts');
  await flushProgress(profile.id);
  const encoded = (await storedUnitPacks()).find(([key]) => key === `itss.progress.${profile.id}`)?.[1];
  assert(encoded, 'Progress is persisted in IndexedDB');
  assert(JSON.parse(JSON.parse(encoded).units['114076'].logbook[markKey]).correctSegments.length === 4, 'IndexedDB retains all concept annotations');
  flushSync(() => root.render(null));
  flushSync(() => root.render(<Harness />));
  await waitFor(() => progress.ready, 'hydrate');
  verifyTicks();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: actual 114076 workbook, partial AI mark, real progress store, single/batch saves, compaction, IndexedDB and reopen retain four pairs of green ticks.';
}
test().catch(error => {
  document.body.dataset.result = 'failed';
  document.getElementById('result')!.textContent = String(error);
});
