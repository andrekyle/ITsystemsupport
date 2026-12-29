import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { UnitPage } from '../src/pages/Course';
import { AssessmentUploadPanel } from '../src/components/AssessmentUploadPanel';
import { EditingProvider } from '../src/components/EditingSidebar';
import { rememberUnitPack } from '../src/lib/unitStorage';
import { builtUnitKey, readBuiltUnit, unitHistory } from '../src/lib/builtUnits';
import { cachedLessonEdits, queueLessonEdits, receiveLessonEdits } from '../src/lib/lessonEditStore';
import { courseScopedUnit } from '../src/lib/courseScope';
import type { LessonEdits } from '../src/store';

const state = globalThis as any;
const tick = () => new Promise(resolve => setTimeout(resolve, 60));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
async function waitFor(check: () => boolean, message: string) {
  for (let i = 0; i < 100; i++) { if (check()) return; await tick(); }
  throw Error(message + ': ' + document.body.textContent?.slice(-1200));
}
const us = '114059';
const editKey = (revision: string) => `itss.lessonedits.${courseScopedUnit(`${us}.built-${revision}`)}`;
const button = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.trim() === label);

async function test() {
  window.fetch = async () => Response.json({ workbook: { title: 'Summative assessment', outcomes: [{
    id: 'so1', specificOutcome: 1, title: 'Network assessment', learningOutcomes: ['Explain networks.'],
    questions: [{ task: 1, text: 'Describe a network.', marks: 5 }],
  }] } });
  const base = { revision: 'uploaded-slides', source: 'Uploaded course material', createdAt: '2026-12-29', aiUsed: false,
    files: { material: { name: 'Keep slides.pdf', type: 'application/pdf', size: 1, uploadedAt: '2026-12-29' } },
    content: { lesson: [{ heading: 'Old heading', paragraphs: ['Older base content'] }, { heading: 'Second slide', paragraphs: ['More content'] }], exercises: [], assignments: [], quiz: [] } };
  rememberUnitPack(builtUnitKey(us), JSON.stringify(base));
  const edits: LessonEdits = { headings: { 0: 'Uploaded slide heading' }, sectionBody: { 0: {
    paragraphs: ['Latest uploaded slide content'], richHtml: '<p>Latest uploaded slide content</p>',
  } }, videos: { 1: ['https://example.com/training.mp4'] }, videoTitles: { training: 'Training video' },
    generatedQuizzes: { 0: [{ q: 'Preserved quiz', options: ['Yes', 'No'], answer: 0 }] },
    figureOrder: { 0: ['uploaded-image'] }, figureScale: { 'uploaded-image': 0.8 }, deletedSections: [1] };
  receiveLessonEdits(editKey(base.revision), JSON.stringify(edits));
  const page = createRoot(document.getElementById('page')!);
  const renderPage = () => page.render(<EditingProvider><div><UnitPage unitId={us}
    profile={{ id: 'publish-slides', name: 'Admin', role: 'Admin' } as any} progress={{ units: {} }}
    toggleActivity={() => {}} saveQuizResult={() => {}} setLogbookField={() => {}} saveExerciseResult={() => {}} navigate={() => {}} /></div></EditingProvider>);
  renderPage();
  await tick(); await tick();
  const video = [...document.querySelectorAll<HTMLButtonElement>('#page button')].find(item => ['Video', 'Lesson'].includes(item.textContent?.trim() ?? ''));
  assert(video, 'Video tab exists'); video.click(); await tick();
  assert(document.querySelector('#page .lesson-section')?.textContent?.includes('Latest uploaded slide content'), 'Latest uploaded slide is visible before publishing');
  const uploader = createRoot(document.getElementById('uploader')!);
  for (const targetTab of [{ id: 'summative-test', title: 'Summative Assessment' }, undefined]) {
    const before = readBuiltUnit(us)!;
    flushSync(() => uploader.render(<AssessmentUploadPanel key={before.revision} unit={{ us, title: 'Networks' } as any}
      content={base.content} hasAssessment={false} targetTab={targetTab} />));
    const input = document.querySelector<HTMLInputElement>('#uploader input[type="file"]')!;
    const transfer = new DataTransfer(); transfer.items.add(new File(['fixture'], 'summative.pdf', { type: 'application/pdf' }));
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => !!document.querySelector('#uploader .assessment-upload-review'), 'Assessment review did not appear');
    const latestEdits = { ...edits, videoTitles: { training: 'Most recent title' } };
    queueLessonEdits(editKey(before.revision), latestEdits);
    state.contentDatabaseError = 'Database unavailable';
    button(document.getElementById('uploader')!, `Publish ${targetTab?.title ?? 'Assessment Instrument'}`)!.click();
    await waitFor(() => !!document.querySelector('#uploader [role="alert"]'), 'Failed save should show an error');
    assert(document.querySelector('#uploader [role="alert"]')?.textContent?.includes('Database unavailable'), 'Failure occurs while saving the slide edits');
    assert(readBuiltUnit(us)!.revision === before.revision, 'Failed edit migration leaves the live unit unchanged');
    state.contentDatabaseError = undefined;
    button(document.getElementById('uploader')!, `Publish ${targetTab?.title ?? 'Assessment Instrument'}`)!.click();
    await waitFor(() => readBuiltUnit(us)!.revision !== before.revision, 'Assessment did not publish');
    await tick(); await tick();
    const published = readBuiltUnit(us)!;
    assert(JSON.stringify(cachedLessonEdits(editKey(published.revision), {})) === JSON.stringify(latestEdits), 'All slide edits follow the new revision, including pending edits');
    const durableEdits = [...state.contentDatabaseRows.values()].find((row: any) => row.key === editKey(published.revision)) as any;
    assert(durableEdits && JSON.stringify(JSON.parse(durableEdits.value)) === JSON.stringify(latestEdits), 'Slide edits persist with the assessment version');
    assert(JSON.stringify(published.content.lesson) === JSON.stringify(before.content.lesson), 'Assessment publishing leaves base slides unchanged');
    assert(published.files.material?.name === 'Keep slides.pdf', 'Uploaded presentation is preserved');
    assert(unitHistory(published).some(version => version.revision === before.revision), 'Previous version stays restorable');
    assert(document.querySelector('#page .lesson-section')?.textContent?.includes('Latest uploaded slide content'), 'Visible slide content survives publishing');
    assert(document.querySelector('#page .lesson-section')?.textContent?.includes('Uploaded slide heading'), 'Visible slide heading survives publishing');
    assert(targetTab ? published.content.editableDocuments?.some(item => item.id === targetTab.id) : published.content.workbook, 'Assessment was saved in its intended tab');
  }
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: summative and standard assessment publishing preserve slide content, videos, quizzes, image layout, pending edits, version history and uploaded materials; failures leave the live revision unchanged';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = error.stack ?? String(error); });
