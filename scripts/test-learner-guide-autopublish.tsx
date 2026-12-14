import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LearnerGuideUpload } from '../src/components/UnitBuilder';
import { readBuiltUnit } from '../src/lib/builtUnits';
import { saveBuiltUnit } from '../src/lib/useBuiltUnit';
import type { UnitContent } from '../src/types';

function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 250; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  throw new Error(`Timed out: ${document.getElementById('fixture')?.textContent}`);
}
async function test() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 20;
  (globalThis as any).guideFixture = { title: 'Learner Guide', sourceName: 'guide.pdf', sourcePageCount: 1, sections: [],
    replica: { title: 'Learner Guide', display: 'image', pages: [{ src: canvas.toDataURL(), width: 20, height: 20, path: '' }], sections: [] } };
  const fixture = document.getElementById('fixture')!;
  const root = createRoot(fixture);
  const content: UnitContent = { lesson: [{ heading: 'Existing lesson', paragraphs: ['Keep this content.'] }], exercises: [], assignments: [], quiz: [] };
  const unit = { us: `auto-guide-${crypto.randomUUID()}`, title: 'Guide upload', nqf: 5, credits: 4, dates: '', time: '' };
  const mount = (id: string, base?: UnitContent) => flushSync(() => root.render(<LearnerGuideUpload key={id} unit={{ ...unit, us: id }} content={base} />));
  async function choose(name = 'guide.pdf') {
    const input = fixture.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new DataTransfer(); transfer.items.add(new File(['%PDF-fixture'], name, { type: 'application/pdf' }));
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => !!fixture.querySelector('[role="alert"]') || fixture.textContent!.includes('uploaded and published'));
  }
  mount(unit.us, content);
  await choose();
  const first = readBuiltUnit(unit.us)!;
  assert(first?.content.learnerGuide, 'Selecting a file publishes immediately without another click');
  assert(first.content.lesson[0].heading === 'Existing lesson', 'Existing lessons are preserved');
  assert(first.files.sourceDocuments?.learnerGuide?.name === 'guide.pdf', 'Original source file is uploaded');
  assert(!fixture.querySelector('.unit-guide-save'), 'Successful uploads require no Save button');
  assert(fixture.textContent?.includes('Replace Learner Guide PDF or HTML'), 'After publication the uploader offers replacement');
  assert(fixture.textContent?.includes('Current guide: guide.pdf'), 'The uploaded filename is visible');

  const emptyId = `${unit.us}-empty`;
  mount(emptyId); await choose();
  assert(readBuiltUnit(emptyId)?.content.learnerGuide, 'A guide publishes on an empty unit');

  await saveBuiltUnit(unit.us, { ...first, revision: crypto.randomUUID(), source: 'Keep source', planSource: 'Keep plan',
    files: { ...first.files, sourceDocuments: { ...first.files.sourceDocuments, practicalTask: first.files.sourceDocuments!.learnerGuide } } });
  mount(unit.us, content); await choose('replacement.pdf');
  const replaced = readBuiltUnit(unit.us)!;
  assert(replaced.files.sourceDocuments?.learnerGuide?.name === 'replacement.pdf', 'Replacement publishes automatically');
  assert(fixture.textContent?.includes('Current guide: replacement.pdf'), 'Replacement updates the displayed filename');
  assert(replaced.files.sourceDocuments?.practicalTask && replaced.source === 'Keep source' && replaced.planSource === 'Keep plan', 'Other files and metadata are preserved');

  mount(unit.us, content); await choose('invalid.pdf');
  assert(fixture.querySelector('[role="alert"]')?.textContent?.includes('could not be read'), 'Conversion errors are shown');
  assert(readBuiltUnit(unit.us)?.revision === replaced.revision, 'Failed conversion preserves the published guide');

  // Fail local persistence after conversion, then retry without selecting the file again.
  const retryId = `${unit.us}-retry`;
  mount(retryId);
  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = () => { throw new Error('Fixture storage failure'); };
  try { await choose(); } finally { IDBObjectStore.prototype.put = originalPut; }
  assert(!readBuiltUnit(retryId), 'Failed publication does not expose a partial unit');
  const retry = fixture.querySelector<HTMLButtonElement>('.unit-guide-save');
  assert(retry?.textContent?.includes('Retry'), 'Failed publication offers a retry');
  retry.click();
  await waitFor(() => !!readBuiltUnit(retryId)?.content.learnerGuide);
  root.unmount();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: automatic guide publication, source upload, empty units, replacement, preserved content, conversion errors and publishing retry.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
