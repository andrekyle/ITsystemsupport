import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useState } from 'react';
import { PoePage } from '../src/pages/Poe';
import { TrackerReportPage } from '../src/pages/TrackerReport';
import { useDeliveryWorkflow, usePoeReviews } from '../src/store';
import { activeCourse, saveCourse } from '../src/data/courses';
import { POE_SECTIONS } from '../src/data/course';
import type { Profile, PoeDoc } from '../src/types';
import { courseScopedKey, courseScopedUnit } from '../src/lib/courseScope';
import { rememberUnitPack } from '../src/lib/unitStorage';
import { builtUnitKey } from '../src/lib/builtUnits';
import { getFileBlob } from '../src/lib/files';
import { getDocument } from 'pdfjs-dist';

const tick = () => new Promise(resolve => setTimeout(resolve, 100));
const assert = (ok: unknown, message: string) => { if (!ok) throw Error(message); };
const learner: Profile = {id: 'tab-learner', name: 'Tab Learner', role: 'Learner', cohortId: 'A', createdAt: '2026-12-30'};
const assessor: Profile = {...learner, id: 'tab-assessor', name: 'Tab Assessor', role: 'Assessor', registrationNumber: 'TEST-ASSESSOR'};
const moderator: Profile = {...learner, id: 'tab-moderator', name: 'Tab Moderator', role: 'Moderator'};
const otherLearner: Profile = {...learner, id: 'first-learner', name: 'A First Learner'};
let reviews: ReturnType<typeof usePoeReviews>;
let workflow: ReturnType<typeof useDeliveryWorkflow>;
function Harness({actor}: {actor: Profile}) {
  reviews = usePoeReviews();
  workflow = useDeliveryWorkflow();
  return <PoePage profile={actor} initialLearnerId={learner.id} />;
}
function EntryHarness({standalone = false}: {standalone?: boolean}) {
  const [selectedLearner, setSelectedLearner] = useState<string>();
  return <div className="app"><div className="body"><main className="content"><div className="content-inner">
    {selectedLearner ? <PoePage profile={assessor} initialLearnerId={selectedLearner} />
      : <TrackerReportPage profile={assessor} onOpenEvidence={standalone ? undefined : setSelectedLearner} />}
  </div></main></div></div>;
}
const root = createRoot(document.getElementById('fixture')!);
async function render(actor: Profile) {
  flushSync(() => root.render(<Harness key={actor.id} actor={actor} />));
  await tick();
}
const doc = (itemId: string): PoeDoc => ({name: `${itemId}-original-layout-v3.pdf`, type: 'application/pdf', size: 4, data: 'data:application/pdf;base64,dGVzdA==', uploadedAt: '2026-12-30T10:00:00Z'});
const sections = POE_SECTIONS.filter(section => !/^\d+\.\s*(?:Knowledge assessments$|Formative assignments\b)/i.test(section.heading) && section.heading !== 'Unit logbooks');
const panel = () => document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
async function tab(index: number) {
  document.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index].click();
  await tick();
  assert(panel(), 'Tab has a visible evidence panel');
}
async function test() {
  localStorage.clear();
  localStorage.setItem('itss.profiles', JSON.stringify([otherLearner, learner, assessor, moderator]));
  saveCourse({...activeCourse(), learnerIds: [learner.id, otherLearner.id]});
  rememberUnitPack(courseScopedKey(`itss.progress.${otherLearner.id}`), JSON.stringify({units: Object.fromEntries(['8252', '10135'].map(unit => [unit, {activities: {}, logbook: {
    'learner-workbook.name': 'Emanuel Kutloano', 'learner-workbook.surname': 'Phiri',
    'learner-workbook.id': '9001010000000', 'learner-workbook.contact': '012 345 6789',
  }}]))}));
  localStorage.setItem('itss.staff-assignments.shared', JSON.stringify(Object.fromEntries([assessor, moderator].map(actor => [actor.id, {
    courseIds: [activeCourse().id], learnerIds: [learner.id, otherLearner.id], courseAssignments: {[activeCourse().id]: {learnerIds: [learner.id, otherLearner.id], cohortRoles: {A: [actor.role]}}},
  }]))));
  await render(assessor);
  workflow.transition(assessor, learner.id, 'awaiting-assessment', undefined, [], 'Assessment', 'Ready');
  workflow.transition(assessor, otherLearner.id, 'awaiting-assessment', undefined, [], 'Assessment', 'Ready');
  await tick();
  for (const section of sections) {
    const item = section.items[0];
    await reviews.saveEvidenceVersion(assessor, learner.id, item.id, doc(item.id));
    await reviews.setStamp(assessor, learner.id, item.id, 'Assessor', doc(item.id), doc(item.id));
  }
  await tick();
  assert(document.querySelectorAll('[role="tab"]').length === 6, 'All six evidence sections are present');
  for (let index = 0; index < sections.length; index++) {
    await tab(index);
    const section = sections[index];
    const table = panel().querySelector('table')!;
    assert(table && !table.classList.contains('workbook-table'), `${section.heading}: shared table layout`);
    const tracksSubmission = section.items.some(item => /^unit-(workbook|summative)-/.test(item.id));
    assert([...table.querySelectorAll('thead th')].map(th => th.textContent).join('|') === (tracksSubmission ? 'Item|Evidence|Submission' : 'Item|Evidence'), `${section.heading}: appropriate columns`);
    if (tracksSubmission) {
      const statuses = table.querySelectorAll('tbody .poe-submission-cell');
      assert(statuses[0]?.textContent?.trim() === 'Not submitted', `${section.heading}: a saved preview without completed answers is not submitted`);
      assert(statuses[1]?.textContent?.trim() === 'Not submitted', `${section.heading}: missing evidence is not submitted`);
    }
    const row = table.querySelector('tbody tr')!;
    assert(row.textContent?.includes(doc(section.items[0].id).name), `${section.heading}: filename is visible`);
    assert(row.querySelector('.poe-view') && row.querySelector('.poe-dl'), `${section.heading}: preview and download actions`);
    const competent = row.querySelector<HTMLButtonElement>('.v-seg.yes')!;
    assert(competent && !competent.disabled, `${section.heading}: stamped evidence can be assessed`);
    competent.click(); await tick();
    assert(reviews.reviews[learner.id]?.[section.items[0].id]?.status === 'competent', `${section.heading}: assessment decision persists`);
  }
  const summative = sections.find(section => /Summative/i.test(section.heading))!;
  assert(summative.items[0].id.startsWith('unit-summative-'), 'Saved summative responses have individual review identities');
  for (const section of sections) await reviews.setStamp(moderator, learner.id, section.items[0].id, 'Moderator', doc(section.items[0].id), doc(section.items[0].id));
  workflow.transition(assessor, learner.id, 'awaiting-moderation', undefined, [], 'Moderation', 'Ready');
  await tick();
  await render(moderator);
  for (let index = 0; index < sections.length; index++) {
    await tab(index);
    const table = panel().querySelector('table')!;
    assert(table.querySelector('thead')?.textContent?.includes('Moderation decision'), `${sections[index].heading}: moderation column`);
    const uphold = [...table.querySelectorAll<HTMLButtonElement>('tbody tr:first-child button')].find(button => button.textContent === 'Uphold result')!;
    assert(uphold && !uphold.disabled, `${sections[index].heading}: stamped result can be moderated`);
    uphold.click(); await tick();
    assert(panel().querySelector('tbody tr:first-child button.uphold[aria-pressed="true"]'), `${sections[index].heading}: moderation selection persists across tabs`);
  }
  assert(document.querySelector('.poe-moderation-submit-trigger')?.textContent?.includes('(6)'), 'All six sections are included in the moderation submission');
  document.querySelector<HTMLButtonElement>('.poe-moderation-submit-trigger')!.click(); await tick();
  document.querySelector<HTMLButtonElement>('.poe-moderation-submit-confirm')!.click(); await tick();
  for (const section of sections) assert(reviews.reviews[learner.id]?.[section.items[0].id]?.moderation?.status === 'confirmed', `${section.heading}: submitted moderation decision persists`);
  workflow.transition(assessor, learner.id, 'awaiting-assessment', undefined, [], 'Assessment', 'Entry point check');
  await tick();
  for (const standalone of [false, true]) {
    flushSync(() => root.render(<EntryHarness key={String(standalone)} standalone={standalone} />));
    await tick();
    const entry = document.querySelector<HTMLButtonElement>(`button[aria-label="Open Assessment Instrument and Logbook for ${learner.name}"]`)!;
    assert(entry, 'Actual Assessment Instrument & Logbook entry is available');
    entry.click(); await tick(); await tick();
    assert(document.querySelector('.poe-page-content'), 'Tracker entry opens the shared POE page');
    assert(!document.querySelector('.modal-overlay, .learner-evidence-modal'), 'Evidence is never nested inside a modal');
    assert(document.querySelector('.poe-viewer')?.textContent?.includes(learner.name), 'Clicked learner is selected instead of the first learner');
    assert(document.querySelectorAll('[role="tab"]').length === 6, 'Tracker entry has all six POE tabs');
    await tab(0);
    document.querySelector<HTMLButtonElement>('[role="tabpanel"]:not([hidden]) .poe-view')!.click();
    await tick(); await tick();
    const preview = document.querySelector<HTMLElement>('.poe-preview-panel')!;
    assert(preview, 'Tracker entry uses the shared document preview');
    const left = document.querySelector('.content')!.getBoundingClientRect();
    assert(left.right <= preview.getBoundingClientRect().left + 1, 'Evidence list fits beside the preview without clipping beneath it');
    document.querySelector<HTMLButtonElement>('[aria-label="Close PDF preview"]')!.click(); await tick();
    assert(!document.querySelector('.poe-preview-panel'), 'Preview closes back to the same POE page');
  }
  // Cover both the 14-page scan and the reported 8-page template workbook.
  const timings: string[] = [];
  for (const unit of ['8252', '10135']) {
    flushSync(() => root.render(<div className="app"><div className="body"><main className="content"><div className="content-inner"><PoePage profile={assessor} initialLearnerId={otherLearner.id} /></div></main></div></div>));
    await tick(); await tick();
    await tab(sections.findIndex(section => section.items.some(item => item.id === `unit-workbook-${unit}`)));
    document.querySelector<HTMLButtonElement>(`[aria-label="View workbook US ${unit}"]`)!.click();
    const started = performance.now();
    await tick();
    const preparing = document.querySelector('[aria-label="Completed workbook preview"]');
    if (preparing) {
      assert(preparing.querySelector('.poe-mark-kind:disabled'), 'Preparing workbook shows disabled marking tools');
      assert(preparing.querySelector('.poe-stamp-button:disabled'), 'Preparing workbook shows disabled stamp');
      assert(!preparing.querySelector<HTMLButtonElement>('.poe-preview-close')!.disabled, 'Close stays enabled during preparation');
      const coverPanel = preparing.querySelector('.lw-cover-panel');
      const coverTable = preparing.querySelector('.lw-cover-table');
      if (coverPanel && coverTable) assert(coverTable.getBoundingClientRect().bottom <= coverPanel.getBoundingClientRect().bottom + 1, 'Cover background contains the complete learner-information table');
    }
    while (!document.querySelector('.poe-mark-kind:not(:disabled)') && performance.now() - started < 90000) await tick();
    assert(document.querySelector('.poe-mark-kind:not(:disabled)'), `Real workbook reaches marking toolbar: ${document.querySelector('.poe-preview-panel')?.textContent?.slice(0, 350)}`);
    assert(document.querySelector('[aria-label="Handwritten note"]'), 'Workbook has handwritten notes');
    assert(document.querySelector('.poe-preview-actions .poe-stamp-button'), 'Workbook has stamp action');
    assert(!document.querySelector('.workbook-preview'), 'Workbook uses standard POE preview styling');
    const previewBounds = document.querySelector('.poe-preview-panel')!.getBoundingClientRect();
    assert(document.querySelector('.content')!.getBoundingClientRect().right <= previewBounds.left + 1, 'Workbook list fits beside PDF');
    const tabs = document.querySelector('.poe-section-tabs')!.getBoundingClientRect();
    for (const button of document.querySelectorAll('[role="tab"]')) {
      const bounds = button.getBoundingClientRect();
      assert(bounds.left >= tabs.left && bounds.right <= tabs.right + 1 && bounds.bottom <= tabs.bottom + 1, `Tab is fully reachable: ${button.textContent}`);
    }
    const renderStarted = performance.now();
    while (!document.querySelector('.poe-pdf-draw-layer') && performance.now() - renderStarted < 15000) await tick();
    const layer = document.querySelector<SVGElement>('.poe-pdf-draw-layer')!;
    assert(layer, 'Generated PDF renders an annotation layer');
    document.querySelector<HTMLButtonElement>('.poe-mark-kind')!.click(); await tick();
    const rect = layer.getBoundingClientRect();
    layer.dispatchEvent(new MouseEvent('click', {bubbles: true, clientX: rect.left + 90, clientY: rect.top + 120}));
    await tick();
    assert(document.querySelector('.poe-pdf-mark'), 'Checkmark can be placed on the generated workbook');
    document.querySelector<HTMLButtonElement>('.poe-stamp-button')!.click();
    const stampStarted = performance.now();
    while (!document.querySelector('[aria-label="Remove assessor stamp"]') && performance.now() - stampStarted < 15000) await tick();
    assert(document.querySelector('[aria-label="Remove assessor stamp"]'), 'Assessor stamp saves on the generated workbook');
    timings.push(`US ${unit}: ${Math.round((performance.now() - started) / 1000)}s including marking and stamping`);
  }
  // A preview generated before the learner answered must not hide later answers.
  const unit = '10135';
  const itemId = `unit-summative-${unit}`;
  rememberUnitPack(builtUnitKey(unit), JSON.stringify({ revision: 'saved-answer-fixture', files: {}, content: {
    lesson: [], exercises: [], assignments: [], quiz: [], editableDocuments: [{ id: 'summative', title: 'Summative Assessment', document: { title: 'Summative', sections: [] },
      workbook: { title: 'Student submission', outcomes: [{ id: 'so1', title: 'Teamwork', specificOutcome: 1, learningOutcomes: [], questions: [{ id: 'q1', task: 1, text: 'Describe teamwork', marks: 5 }] }] } }],
  } }));
  rememberUnitPack(`itss.unittablayout.${courseScopedUnit(unit)}.shared`, JSON.stringify({ hidden: [], custom: [{ id: 'summative', title: 'Summative Assessment', text: '' }] }));
  await render(assessor);
  await reviews.saveEvidenceVersion(assessor, learner.id, itemId, { ...doc(itemId), name: `US-${unit}-completed-summative-assessment-original-layout-v4.pdf` });
  await tab(sections.findIndex(section => /Summative/i.test(section.heading)));
  const answer = 'STUDENT ANSWER: I coordinate tasks and communicate deadlines with my team.';
  rememberUnitPack(courseScopedKey(`itss.progress.${learner.id}`), JSON.stringify({ units: { [unit]: { activities: {}, logbook: {
    'editable-document.summative.learner-workbook.so1.q1.answer': answer,
  } } } }));
  const row = [...panel().querySelectorAll('tbody tr')].find(row => row.textContent?.includes(`US ${unit}`))!;
  assert(row, 'Summative assessment row is available');
  row.querySelector<HTMLButtonElement>('.poe-view')!.click();
  const summativeStarted = performance.now();
  while (!document.querySelector('.poe-mark-kind:not(:disabled)') && performance.now() - summativeStarted < 90000) await tick();
  assert(document.querySelector('.poe-mark-kind:not(:disabled)'), 'Stale summative preview is rebuilt');
  const latestReviews = (await import('../src/store')).refreshPoeReviews;
  const updated = (await latestReviews())[learner.id]?.[itemId]?.evidence;
  assert(updated && updated.data !== doc(itemId).data, 'New assessment evidence replaces the stale generated copy');
  const blob = await getFileBlob(updated!);
  assert(blob, 'Updated student submission PDF is available');
  const loadingTask = getDocument({ data: new Uint8Array(await blob!.arrayBuffer()) });
  const pdf = await loadingTask.promise;
  let text = '';
  for (let page = 1; page <= pdf.numPages; page++) {
    const content = await (await pdf.getPage(page)).getTextContent();
    text += content.items.map(item => 'str' in item ? item.str : '').join(' ');
  }
  await loadingTask.destroy();
  assert(text.includes('STUDENT ANSWER: I coordinate tasks'), 'Generated PDF contains the latest saved student answer');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = `PASS: all six assessment/moderation tabs; tracker entry; preparation toolbar; PDF rendering, checkmarks and saved stamps; stale summative PDF rebuilt with latest student answer. ${timings.join('; ')}`;
}
test().catch(error => {document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error.stack || error);});
