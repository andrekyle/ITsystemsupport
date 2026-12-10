import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { WorkbookMemo, memoProcessingGroups } from '../src/components/WorkbookMemo';
import { WorkbookTaskAnswer } from '../src/components/WorkbookTaskAnswer';
import { rememberUnitPack } from '../src/lib/unitStorage';
import { builtUnitKey } from '../src/lib/builtUnits';
import { workbookGuideContext } from '../src/lib/workbookGuideContext';
import type { WorkbookMemoState } from '../src/store';
const assert = (ok: unknown, message: string) => { if (!ok) throw Error(message); };
const unitId = '9533';
const guideText = 'Page 7: Mediation uses an independent person to facilitate conflict resolution.';
const guide = { title: 'Learner Guide', sourceName: '9533 Learner Guide.pdf', sourceText: guideText, sections: [] };
const question = { id: 'saved-question', task: 14, text: 'Explain mediation.', marks: 0 };
const rubricTask = { ...question, marks: 4, modelAnswer: `${guideText} (Learner guide, page 7)` };
const memoItem = { id: 'so1', question: 'Resolve conflict', maxMarks: 4, tasks: [rubricTask],
  criteria: [{ id: 'c1', taskId: question.id, text: 'Independent facilitator', marks: 4 }] };
let extractBody: any, markBody: any;
const extractBodies: any[] = [];
const releaseExtractions: (() => void)[] = [];
let holdExtractions = true;
const outcomes = ['so1', 'so2', 'so3'].map(id => ({ id, question: 'Resolve conflict', maxMarks: 0,
  tasks: [{ ...question, id: id === 'so1' ? question.id : `${id}-question`, sourceLabel: 'Question 1', assessmentSection: 'summative' }] }));
const originalFetch = window.fetch;
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 30)); }
  throw Error(`Timed out: ${document.getElementById('fixture')?.textContent}`);
}
function Harness() {
  const [memo, setMemo] = useState<WorkbookMemoState>({ items: [] });
  const [values, setValues] = useState<Record<string, string | boolean>>({ answer: 'An independent person facilitates discussions.' });
  const profile = { id: 'admin', name: 'Admin', role: 'Admin' } as const;
  return <><WorkbookMemo profile={profile as any} unitId={unitId} learnerGuide={guide}
    blueprint={outcomes}
    memo={memo} onChange={setMemo} />
    <WorkbookTaskAnswer unitId={unitId} profile={profile as any} outcomeId="so1" task={question} memoItem={memo.items[0]}
      valueKey="answer" markKey="mark" values={values} onChange={(key, value) => setValues(current => ({ ...current, [key]: value }))} />
  </>;
}
async function test() {
  rememberUnitPack(builtUnitKey(unitId), JSON.stringify({ revision: 'guide-fixture', source: '', files: {},
    content: { lesson: [], exercises: [], assignments: [], quiz: [], learnerGuide: guide } }));
  window.fetch = async (input, init) => {
    if (String(input) === '/api/workbook-memo') {
      const body = JSON.parse(String(init?.body));
      if (body.mode === 'extract') {
        extractBodies.push(body); if (body.blueprint[0].id === 'so1') extractBody = body;
        if (holdExtractions) await new Promise<void>(resolve => releaseExtractions.push(resolve));
        return Response.json({ items: body.blueprint.map((outcome: any) => ({ ...memoItem, id: outcome.id,
          tasks: [{ ...rubricTask, id: outcome.id === 'so1' ? 'legacy-question-id' : outcome.tasks[0].id }],
          criteria: [{ ...memoItem.criteria[0], taskId: outcome.id === 'so1' ? 'legacy-question-id' : outcome.tasks[0].id }] })) });
      }
      markBody = body;
      if (body.mode === 'check') return Response.json({ results: [{ id: 'so1', awarded: 0, maxMarks: 0, scored: false, feedback: 'Checked against the guide.', correctSegments: ['An independent person facilitates discussions.'], incorrectSegments: [] }] });
      return Response.json({ results: [{ id: 'so1', awarded: 4, maxMarks: 4, feedback: 'Grounded in the guide.', correctSegments: ['An independent person facilitates discussions.'], incorrectSegments: [] }] });
    }
    return originalFetch(input, init);
  };
  const root = createRoot(document.getElementById('fixture')!);
  root.render(<Harness />);
  await waitFor(() => !!document.querySelector('input[type="file"]'));
  const guideOnlyCheck = document.querySelector<HTMLButtonElement>('[aria-label="Check my answer with AI"]')!;
  assert(guideOnlyCheck && !guideOnlyCheck.disabled, 'Check my answer is available before memo criteria exist');
  guideOnlyCheck.click();
  await waitFor(() => !!document.querySelector('.workbook-task-score'));
  assert(markBody.mode === 'check' && markBody.learnerGuideText === guideText, 'Missing rubric uses a grounded answer check');
  assert(document.querySelector('.workbook-task-score')?.textContent?.includes('Answer checked'), 'Unscored checking displays feedback');
  assert(!document.querySelector('.workbook-task-score')?.textContent?.includes('0/0'), 'Unspecified marks never display a false score');
  root.render(<Harness key="with-memo" />);
  await waitFor(() => !!document.querySelector('textarea') && !document.querySelector('.workbook-task-score'));
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const files = new DataTransfer(); files.items.add(new File(['%PDF-fixture'], '9533 Memo4.pdf', { type: 'application/pdf' }));
  input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(() => releaseExtractions.length === 3);
  assert(document.querySelector('[role="status"]')?.textContent?.includes('0/3 groups'), 'File transfer and answer preparation are distinct stages');
  assert(extractBodies.every(body => body.memoText?.includes('FORMATIVE MEMO') && !body.fileData && !body.fileUrl), 'Readable PDFs use text instead of slower PDF inputs');
  assert(extractBodies.every(body => body.learnerGuideText === guideText), 'Every parallel group retains learner-guide ground truth');
  holdExtractions = false; releaseExtractions.forEach(release => release());
  await waitFor(() => !!document.querySelector('.workbook-memo-ready'));
  assert(extractBody.learnerGuideText === guideText, 'Memo upload sends actual guide text');
  assert(extractBody.blueprint[0].tasks[0].id === question.id, 'Existing answer keys reach extraction');
  assert(extractBody.blueprint[0].tasks[0].assessmentSection === 'summative', 'Assessment section distinguishes repeated question numbers');
  const markButton = document.querySelector<HTMLButtonElement>('[aria-label="Check my answer with AI"]')!;
  assert(markButton && !markButton.disabled, 'Memo enables individual marking');
  markButton.click();
  await waitFor(() => !!document.querySelector('.workbook-task-score'));
  assert(markBody.learnerGuideText === guideText, 'Individual marking sends the guide');
  assert(markBody.items[0].maxMarks === 4, 'Scoring uses memo marks when the assessment had zero');
  assert(markBody.items[0].tasks[0].modelAnswer === rubricTask.modelAnswer, 'Scoring uses the grounded memo answer');
  assert(markBody.items[0].tasks[0].id === 'legacy-question-id', 'Older memo IDs are resolved without losing marking criteria');
  assert(document.querySelector('.workbook-task-score')?.textContent?.includes('4/4'), 'Actual memo score is displayed');
  const scanned = new DataTransfer(); scanned.items.add(new File(['%PDF-scan'], 'scan.pdf', { type: 'application/pdf' }));
  input.files = scanned.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(() => extractBodies.length === 6);
  assert(extractBodies.slice(3).every(body => !body.memoText && body.fileData?.startsWith('data:application/pdf;base64,')), 'Scanned PDFs retain the complete original PDF path');
  const manyOutcomes = Array.from({ length: 10 }, (_, i) => ({ ...outcomes[0], id: `outcome-${i}` }));
  const groups = memoProcessingGroups(manyOutcomes);
  assert(groups.length === 3 && new Set(groups.flat().map(outcome => outcome.id)).size === 10, 'Concurrency stays bounded and no outcomes are dropped');
  const noGuide = await workbookGuideContext('no-published-guide');
  assert(!Object.keys(noGuide).length, 'Missing guide does not substitute another unit');
  const layered = await workbookGuideContext('layer-fixture', { title: 'Guide', sections: [], replica: { pages: [{ layer: { text: [{ t: 'Layered guide fact' }] } }] } } as any);
  assert(layered.learnerGuideText?.includes('Layered guide fact'), 'Older guides use saved text layers');
  const sourceOnly = 'source-only-guide';
  rememberUnitPack(builtUnitKey(sourceOnly), JSON.stringify({ revision: 'scan', source: '', content: { lesson: [], exercises: [], assignments: [], quiz: [] },
    files: { sourceDocuments: { learnerGuide: { name: 'Guide.pdf', type: 'application/pdf', size: 4, data: 'data:application/pdf;base64,JVBERg==', uploadedAt: '2026-12-10' } } } }));
  const pdf = await workbookGuideContext(sourceOnly);
  assert(pdf.learnerGuideData?.startsWith('data:application/pdf;base64,'), 'Image-only guides attach their original PDF');
  root.unmount(); window.fetch = originalFetch;
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Real memo upload and individual marking receive the published guide, preserve task identity and use memo answers and marks; text-layer and original-PDF fallback; missing guide stays unit-scoped.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = error.stack; });
