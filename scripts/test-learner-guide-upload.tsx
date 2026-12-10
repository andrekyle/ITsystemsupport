import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LearnerGuideUpload } from '../src/components/UnitBuilder';
import { builtUnitKey, readBuiltUnit } from '../src/lib/builtUnits';
import { persistUnitPack, rememberUnitPack } from '../src/lib/unitStorage';
import type { UnitContent } from '../src/types';

const fixtureState = globalThis as typeof globalThis & { guideFixture: unknown; exportCalls: number; failExports: boolean };
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 250; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  throw new Error(`Timed out: ${document.getElementById('fixture')?.textContent}`);
}
async function test() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 20;
  fixtureState.guideFixture = { title: 'Learner Guide', sourceName: 'guide.pdf', sourcePageCount: 1, sections: [],
    replica: { title: 'Learner Guide', display: 'image', pages: [{ src: canvas.toDataURL(), width: 20, height: 20, path: '' }], sections: [] } };
  fixtureState.exportCalls = 0;
  const fixture = document.getElementById('fixture')!;
  const root = createRoot(fixture);
  const content: UnitContent = { lesson: [{ heading: 'Existing lesson', paragraphs: ['Keep this content.'] }], exercises: [], assignments: [], quiz: [] };
  const unit = { us: `guide-${crypto.randomUUID()}`, title: 'Guide upload', nqf: 5, credits: 4, dates: '', time: '' };
  const mount = (id: string, base?: UnitContent) => flushSync(() => root.render(<LearnerGuideUpload key={id} unit={{ ...unit, us: id }} content={base} />));
  async function choose(name = 'guide.pdf') {
    const input = fixture.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new DataTransfer(); transfer.items.add(new File(['%PDF-fixture'], name, { type: 'application/pdf' }));
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => !!fixture.querySelector('[role="alert"]') || !!fixture.querySelector('.unit-guide-save'));
  }
  async function save(id: string) {
    fixture.querySelector<HTMLButtonElement>('.unit-guide-save')!.click();
    await waitFor(() => !!readBuiltUnit(id)?.content.learnerGuide);
    await waitFor(() => !fixture.querySelector('.unit-guide-save'));
  }
  mount(unit.us, content);
  await choose();
  assert(!readBuiltUnit(unit.us), 'Preview must not publish a unit');
  fixtureState.failExports = true;
  fixture.querySelector<HTMLButtonElement>('.unit-guide-save')!.click();
  await waitFor(() => !!fixture.querySelector('[role="alert"]'));
  assert(!readBuiltUnit(unit.us), 'Failed preparation must not publish a partial unit');
  assert(fixture.querySelector('.unit-guide-save'), 'Failed save retains the preview for retry');
  fixtureState.failExports = false;
  await save(unit.us);
  const first = readBuiltUnit(unit.us)!;
  assert(first.content.lesson[0].heading === 'Existing lesson', 'Upload preserves the supplied lesson without requiring generation');
  assert(first.files.pdf && first.files.pptx && first.files.answers && first.files.sourceDocuments?.learnerGuide, 'First upload stores all downloads and the source');

  mount(`${unit.us}-empty`);
  await choose(); await save(`${unit.us}-empty`);
  assert(readBuiltUnit(`${unit.us}-empty`)?.content.lesson.length === 0, 'Guide publishes on an empty unit');

  mount(unit.us, content);
  await choose();
  const updated = { ...first, revision: 'newer', source: 'Keep source', planSource: 'Keep plan',
    content: { ...first.content, lesson: [{ heading: 'Newer lesson', paragraphs: ['Keep latest changes.'] }] },
    files: { ...first.files, logbook: first.files.pdf, sourceDocuments: { ...first.files.sourceDocuments, practicalTask: first.files.answers } } };
  const key = builtUnitKey(unit.us), value = JSON.stringify(updated);
  await persistUnitPack(key, value); rememberUnitPack(key, value);
  const exportsBefore = fixtureState.exportCalls;
  await save(unit.us);
  const replaced = readBuiltUnit(unit.us)!;
  assert(replaced.content.lesson[0].heading === 'Newer lesson', 'Save retains content updated after the preview');
  assert(replaced.files.logbook && replaced.files.sourceDocuments?.practicalTask && replaced.source === 'Keep source' && replaced.planSource === 'Keep plan', 'Save retains other files and metadata');
  assert(fixtureState.exportCalls === exportsBefore, 'Existing complete downloads do not need regeneration');

  mount(`${unit.us}-bad`);
  await choose('invalid.pdf');
  assert(fixture.querySelector('[role="alert"]')?.textContent?.includes('could not be read'), 'Conversion errors are visible');
  assert(!fixture.querySelector('.unit-guide-save'), 'Failed conversion cannot be published');
  root.unmount();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: guide upload publishes without a generated unit, preserves existing content and files, retries failed saves, and reports conversion errors.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
