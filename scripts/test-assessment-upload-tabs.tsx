import { createRoot } from 'react-dom/client';
import { UnitPage } from '../src/pages/Course';
import { rememberUnitPack } from '../src/lib/unitStorage';
import '../src/styles.css';

const state = globalThis as any;
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 100; i++) { if (check()) return; await tick(); }
  throw new Error('Timed out waiting for upload state');
}
function tab(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button => button.textContent?.trim() === label);
  assert(button, `Tab exists: ${label}`); return button;
}
async function test() {
  const originalFetch = window.fetch;
  let finishAi: (() => void) | undefined;
  window.fetch = async (input, init) => {
    if (String(input).includes('/api/build-learner-workbook')) {
      await new Promise<void>(resolve => { finishAi = resolve; });
      return new Response(JSON.stringify({ workbook: { title: 'Assessment upload', outcomes: [{ id: 'so1', specificOutcome: 1, title: 'Retained outcome', questions: [{ task: 1, text: 'Retained activity', marks: 5 }] }] } }), { status: 200 });
    }
    return originalFetch(input, init);
  };
  // 114059 has no built-in assessment guide: exercise the initially empty tab.
  rememberUnitPack('itss.unitbuilder.114059.shared', JSON.stringify({ revision: 'tabs-fixture', source: '', files: {}, content: { lesson: [], exercises: [], assignments: [], quiz: [] } }));
  const root = createRoot(document.getElementById('fixture')!);
  root.render(<UnitPage unitId="114059" profile={{ id: 'upload-tab-admin', name: 'Admin', role: 'Super User' } as any}
    progress={{ units: {} }} toggleActivity={() => {}} saveQuizResult={() => {}} setLogbookField={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />);
  await tick(); await tick();
  tab('Assessment Guide').click(); await tick();
  const input = document.querySelector<HTMLInputElement>('[aria-label="Upload Learner Workbook PDF"]')!;
  assert(input, 'Assessment upload is available');
  const transfer = new DataTransfer(); transfer.items.add(new File(['%PDF-fixture'], 'assessment.pdf', { type: 'application/pdf' }));
  input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(() => !!state.finishConversion);
  const panel = input.closest('.unit-workbook-publish')!;
  assert(panel.textContent?.includes('50%'), 'Processing progress is displayed');
  tab('Notes').click(); await tick();
  assert(getComputedStyle(panel).display === 'none', 'Upload panel is hidden on another tab');
  assert(input.isConnected, 'Uploader remains mounted after switching tabs');
  tab('Assessment Guide').click(); await tick();
  assert(document.querySelector('[aria-label="Upload Learner Workbook PDF"]') === input, 'Same upload instance is restored');
  assert(input.disabled && panel.textContent?.includes('50%'), 'In-flight progress is preserved');
  tab('Notes').click(); await tick();
  state.finishConversion();
  await waitFor(() => !!finishAi);
  finishAi!();
  await waitFor(() => !!panel.querySelector('.unit-guide-save'));
  tab('Assessment Guide').click(); await tick();
  assert(panel.textContent?.includes('Retained outcome'), 'Conversion and AI complete while away');
  assert(panel.querySelector<HTMLButtonElement>('.unit-guide-save')?.disabled === false, 'Prepared guide remains ready to publish');
  tab('Notes').click(); await tick(); tab('Assessment Guide').click(); await tick();
  assert(panel.textContent?.includes('Retained outcome'), 'Prepared results survive repeated tab switches');
  assert(state.conversionCalls === 1, 'Tab switches never restart processing');
  root.unmount(); window.fetch = originalFetch;
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Assessment Guide upload continues across tab switches; progress, AI results and the publish action are retained.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
