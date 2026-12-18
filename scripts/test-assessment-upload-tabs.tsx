import { createRoot } from 'react-dom/client';
import { UnitPage } from '../src/pages/Course';
import { rememberUnitPack } from '../src/lib/unitStorage';
import { assessmentGuideLabel } from '../src/lib/assessmentGuideLabel';
import { readBuiltUnit } from '../src/lib/builtUnits';
import '../src/styles.css';

const state = globalThis as any;
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
async function waitFor(check: () => boolean) {
  for (let i = 0; i < 100; i++) { if (check()) return; await tick(); }
  throw new Error(`Timed out waiting for upload state: ${check.toString()}\n${document.getElementById('fixture')?.textContent?.slice(-1800)}`);
}
function tab(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button => button.textContent?.trim() === label);
  assert(button, `Tab exists: ${label}`); return button;
}
async function test() {
  assert(assessmentGuideLabel('Assessment Instrument') === 'Assessment Instrument', 'Legacy saved titles use current terminology');
  const originalFetch = window.fetch;
  let finishAi: (() => void) | undefined;
  let generationAttempts = 0;
  window.fetch = async (input, init) => {
    if (String(input).includes('/api/build-learner-workbook')) {
      generationAttempts++;
      await new Promise<void>(resolve => { finishAi = resolve; });
      if (generationAttempts === 1) return Response.json({ error: 'Temporary generation failure' }, { status: 503 });
      return new Response(JSON.stringify({ workbook: { title: 'Assessment upload', outcomes: [{ id: 'so1', specificOutcome: 1, title: 'Retained outcome', learningOutcomes: ['Identify network resources.'], questions: [{ task: 1, text: '1. Retained activity (5)', marks: 5 }] }] } }), { status: 200 });
    }
    return originalFetch(input, init);
  };
  // Keep a separate presentation while replacing this unit's assessment.
  rememberUnitPack('itss.unitbuilder.114074.shared', JSON.stringify({ revision: 'tabs-fixture', source: '', files: {}, content: { lesson: [], exercises: [], assignments: [], quiz: [], learnerGuide: { title: 'Published learner guide', sourceName: 'original-guide.pdf', sections: [] } } }));
  const root = createRoot(document.getElementById('fixture')!);
  root.render(<UnitPage unitId="114074" profile={{ id: 'upload-tab-admin', name: 'Admin', role: 'Admin' } as any}
    progress={{ units: {} }} toggleActivity={() => {}} saveQuizResult={() => {}} setLogbookField={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />);
  await tick(); await tick();
  tab('Learner Guide').click(); await tick();
  const guideUpload = document.querySelector<HTMLElement>('.unit-guide-publish');
  assert(guideUpload && !guideUpload.hidden, 'Published guides keep the replacement uploader available on their tab');
  assert(guideUpload.querySelector('h2')?.textContent === 'Replace Learner Guide', 'Existing guide offers a clear replacement action');
  assert(guideUpload.textContent?.includes('original-guide.pdf'), 'Current guide filename is shown');
  assert(guideUpload.querySelector('input[type="file"]'), 'A replacement file can be selected');
  tab('Assessment Instrument').click(); await tick();
  assert(guideUpload.hidden, 'Guide replacement is hidden on other tabs');
  const existingAssessmentUpload = document.querySelector<HTMLElement>('.unit-workbook-publish');
  assert(existingAssessmentUpload && !existingAssessmentUpload.hidden, 'Unit 114074 shows its assessment uploader alongside the bundled instrument');
  assert(existingAssessmentUpload.querySelector('[aria-label="Upload Assessment Instrument PDF"]'), 'Unit 114074 accepts an assessment PDF before deleting its bundled instrument');
  function button(label: string, scope: ParentNode = document) {
    const found = [...scope.querySelectorAll<HTMLButtonElement>('button')].find(item => (item.getAttribute('aria-label') || item.textContent?.trim()) === label);
    assert(found, `Button exists: ${label}`); return found;
  }
  button('Delete Assessment Instrument').click(); await tick();
  button('Cancel', document.querySelector('[role="dialog"]')!).click(); await tick();
  assert(!readBuiltUnit('114074')?.content.assessmentInstrumentDeleted, 'Cancel preserves the bundled assessment');
  button('Delete Assessment Instrument').click(); await tick();
  button('Delete', document.querySelector('[role="dialog"]')!).click();
  await waitFor(() => !!readBuiltUnit('114074')?.content.assessmentInstrumentDeleted);
  await tick();
  assert(!document.querySelector('.lw-document'), 'Deleting a bundled instrument suppresses its fallback');
  assert(document.querySelector('.assessment-upload-heading h2')?.textContent === 'Create Assessment Instrument', 'Deletion leaves the upload control ready for a replacement');
  const upload = document.querySelector<HTMLElement>('.unit-workbook-publish')!;
  assert(!document.querySelector('.unit-tab-empty'), 'Do not stack a redundant empty card above the app upload panel');
  assert(upload.querySelector('.assessment-upload-heading'), 'Assessment upload has an app heading');
  const input = document.querySelector<HTMLInputElement>('[aria-label="Upload Assessment Instrument PDF"]')!;
  assert(input, 'Assessment upload is available');
  const transfer = new DataTransfer(); transfer.items.add(new File(['%PDF-fixture'], 'assessment.pdf', { type: 'application/pdf' }));
  input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(() => !!state.finishConversion);
  const panel = input.closest('.unit-workbook-publish')!;
  assert(panel.textContent?.includes('50%'), 'Processing progress is displayed');
  tab('Notes').click(); await tick();
  assert(getComputedStyle(panel).display === 'none', 'Upload panel is hidden on another tab');
  assert(input.isConnected, 'Uploader remains mounted after switching tabs');
  tab('Assessment Instrument').click(); await tick();
  assert(document.querySelector('[aria-label="Upload Assessment Instrument PDF"]') === input, 'Same upload instance is restored');
  assert(input.disabled && panel.textContent?.includes('50%'), 'In-flight progress is preserved');
  tab('Notes').click(); await tick();
  state.finishConversion();
  await waitFor(() => !!finishAi);
  finishAi!();
  await waitFor(() => !!panel.querySelector('[role="alert"]'));
  tab('Assessment Instrument').click(); await tick();
  const retry = [...panel.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Retry generation');
  assert(retry, 'Failed extraction offers retry without selecting the PDF again');
  finishAi = undefined;
  retry.click();
  await waitFor(() => !!finishAi);
  finishAi!();
  await waitFor(() => !!panel.querySelector('.unit-guide-save'));
  tab('Assessment Instrument').click(); await tick();
  assert(panel.querySelector<HTMLInputElement>('.assessment-review-title')?.value === 'Retained outcome', 'Conversion and AI complete while away');
  assert(panel.querySelector<HTMLButtonElement>('.unit-guide-save')?.disabled === false, 'Prepared guide remains ready to publish');
  assert(panel.querySelector<HTMLTextAreaElement>('[aria-label="Task 1 question"]')?.value === 'Retained activity', 'Review wording excludes the question number and total marks');
  tab('Notes').click(); await tick(); tab('Assessment Instrument').click(); await tick();
  assert(panel.querySelector<HTMLInputElement>('.assessment-review-title')?.value === 'Retained outcome', 'Prepared results survive repeated tab switches');
  assert(state.conversionCalls === 1, 'Tab switches never restart processing');
  function editReview(label: string, value: string) {
    const field = panel.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`);
    assert(field, `Editable review field exists: ${label}`);
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  editReview('Specific outcome 1 title', 'Edited outcome'); await tick();
  editReview('Specific outcome 1 learning outcome 1', 'Edited learning outcome'); await tick();
  editReview('Task 1 label', '1(a)'); await tick();
  editReview('Task 1 question', 'Edited activity\nExplain your answer.'); await tick();
  editReview('Task 1 marks', '12'); await tick();
  tab('Notes').click(); await tick(); tab('Assessment Instrument').click(); await tick();
  assert(panel.querySelector<HTMLTextAreaElement>('[aria-label="Task 1 question"]')?.value === 'Edited activity\nExplain your answer.', 'Review edits survive tab switches');
  const latest = readBuiltUnit('114074')!;
  latest.content.studyNotes = [{ title: 'Concurrent edit', text: 'Retain this change' }];
  latest.files.material = { name: 'Keep presentation.pdf', type: 'application/pdf', size: 1, data: 'data:application/pdf;base64,eA==', uploadedAt: '2026-12-10' };
  rememberUnitPack('itss.unitbuilder.114074.shared', JSON.stringify(latest));
  panel.querySelector<HTMLButtonElement>('.unit-guide-save')!.click();
  await waitFor(() => !!readBuiltUnit('114074')?.content.learnerWorkbook?.workbookTemplateBuilt);
  const published = readBuiltUnit('114074')!;
  const reviewedOutcome = published.content.workbook!.outcomes[0];
  assert(reviewedOutcome.title === 'Edited outcome' && reviewedOutcome.learningOutcomes[0] === 'Edited learning outcome', 'Publishing retains edited outcome text');
  assert(reviewedOutcome.questions[0].text === 'Edited activity\nExplain your answer.' && reviewedOutcome.questions[0].marks === 12 && reviewedOutcome.questions[0].sourceLabel === '1(a)', 'Publishing retains edited question, marks and printed task label');
  assert(reviewedOutcome.questions[0].id === 'outcome-1-task-1' && reviewedOutcome.questions[0].task === 1, 'Editing retains stable answer keys');
  assert(published.files.material?.name === 'Keep presentation.pdf', 'Publishing retains the presentation');
  assert(published.content.studyNotes?.[0].text === 'Retain this change', 'Publishing merges with the newest course edits');
  assert(published.files.sourceDocuments?.learnerWorkbook?.name === 'assessment.pdf', 'The original PDF is archived');
  tab('Assessment Instrument').click(); await tick();
  await waitFor(() => !!document.querySelector('.lw-cover'));
  assert(document.querySelector('.lw-cover h1')?.textContent === 'ASSESSMENT UPLOAD', 'Published guide uses the extracted cover title');
  assert(document.querySelector('.lw-outcome-head strong')?.textContent === 'SPECIFIC OUTCOME 1.', 'Extracted outcomes render with one numbered heading');
  assert(document.querySelector('.lw-document textarea'), 'Published activities have learner answer fields');
  assert(!document.querySelector('iframe,object,embed'), 'The published assessment is app HTML');
  assert(!published.content.assessmentInstrumentDeleted, 'Publishing clears the deletion marker');
  button('Delete Assessment Instrument').click(); await tick();
  button('Delete', document.querySelector('[role="dialog"]')!).click();
  await waitFor(() => !!readBuiltUnit('114074')?.content.assessmentInstrumentDeleted);
  await tick();
  const deleted = readBuiltUnit('114074')!;
  assert(!deleted.content.workbook && !deleted.content.learnerWorkbook && !deleted.files.sourceDocuments?.learnerWorkbook, 'Deletion removes both assessment representations and the active source reference');
  assert(deleted.content.studyNotes?.[0].text === 'Retain this change' && deleted.files.material?.name === 'Keep presentation.pdf', 'Deleting preserves other unit content and files');
  assert(deleted.history?.some(version => version.content.workbook), 'Previous assessment remains restorable in version history');
  const durable = [...state.contentDatabaseRows.values()].find((row:any) => row.key === 'itss.unitbuilder.114074.shared') as any;
  assert(durable && JSON.parse(durable.value).content.assessmentInstrumentDeleted, 'Deletion persists in the shared database');
  assert(!document.querySelector('.lw-document'), 'Deleted uploaded instrument does not reveal the bundled one');
  const replacementInput = document.querySelector<HTMLInputElement>('[aria-label="Upload Assessment Instrument PDF"]')!;
  const replacement = new DataTransfer(); replacement.items.add(new File(['%PDF-fixture'], 'replacement.pdf', { type: 'application/pdf' }));
  state.finishConversion = undefined; finishAi = undefined;
  replacementInput.files = replacement.files; replacementInput.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(() => !!state.finishConversion); state.finishConversion();
  await waitFor(() => !!finishAi); finishAi!();
  await waitFor(() => !!panel.querySelector('.unit-guide-save'));
  panel.querySelector<HTMLButtonElement>('.unit-guide-save')!.click();
  await waitFor(() => readBuiltUnit('114074')?.files.sourceDocuments?.learnerWorkbook?.name === 'replacement.pdf');
  await waitFor(() => !!document.querySelector('.lw-document textarea'));
  assert(!readBuiltUnit('114074')?.content.assessmentInstrumentDeleted, 'Reupload restores the assessment after deletion');
  root.unmount();
  // This filename used to force 114076 back to its bundled workbook even
  // after a newly generated editable assessment had been published.
  rememberUnitPack('itss.unitbuilder.114076.shared', JSON.stringify({ ...published, content: { ...published.content, learnerWorkbook: { ...published.content.learnerWorkbook, sourceName: 'US-114076-Learner-Workbook.pdf' } } }));
  localStorage.setItem('itss.unittab.us', '114076');localStorage.setItem('itss.unittab', 'workbook');
  const learnerRoot = createRoot(document.getElementById('fixture')!);
  learnerRoot.render(<UnitPage unitId="114076" profile={{ id: 'assessment-learner', name: 'Learner', role: 'Learner' } as any}
    progress={{ units: { '114076': { activities: {}, logbook: { 'learner-workbook.outcome-1.outcome-1-task-1.answer': 'My saved response' } } } } as any} toggleActivity={() => {}} saveQuizResult={() => {}} setLogbookField={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />);
  await waitFor(() => !!document.querySelector('.lw-outcome-head'));
  assert(document.querySelector('.lw-question')?.textContent?.includes('Edited activity'), 'Newly published 114076 assessment takes precedence over the bundled workbook');
  assert([...document.querySelectorAll<HTMLTextAreaElement>('.lw-document textarea')].some(input => input.value === 'My saved response'), 'Learner answers reload into the generated answer fields');
  assert(!document.querySelector('[aria-label="Upload Assessment Instrument PDF"]'), 'Learners cannot replace assessment content');
  assert(![...document.querySelectorAll('button')].some(item => item.textContent?.includes('Delete Assessment Instrument')), 'Learners cannot delete assessment content');
  learnerRoot.unmount();
  rememberUnitPack('itss.unittablayout.114074.shared', JSON.stringify({hidden:[],custom:[{id:'custom-summative',title:'Summative Assessment',text:''}]}));
  localStorage.setItem('itss.unittab.us', '114074'); localStorage.setItem('itss.unittab', 'custom-summative');
  const mainAssessmentBefore = JSON.stringify(readBuiltUnit('114074')!.content.workbook);
  const mainSourceBefore = readBuiltUnit('114074')!.files.sourceDocuments?.learnerWorkbook?.name;
  const summativeRoot = createRoot(document.getElementById('fixture')!);
  function renderSummative(role: string) {
    summativeRoot.render(<UnitPage unitId="114074" profile={{id:'summative-user',name:'Test',role} as any}
      progress={{units:{'114074':{activities:{},logbook:{
        'learner-workbook.name':'Main assessment learner',
        'editable-document.custom-summative.learner-workbook.name':'Summative learner',
        'editable-document.custom-summative.learner-workbook.custom-summative.outcome-1.custom-summative.outcome-1-task-1.answer':'Saved summative response',
      }}}} as any} toggleActivity={()=>{}} saveQuizResult={()=>{}} setLogbookField={()=>{}} saveExerciseResult={()=>{}} navigate={()=>{}} />);
  }
  renderSummative('Admin'); await tick(); await tick();
  const summativeInput = document.querySelector<HTMLInputElement>('[aria-label="Upload Summative Assessment PDF"]');
  assert(summativeInput, 'Summative tab uses the assessment instrument generator');
  const summativeUpload = document.querySelector<HTMLElement>('.custom-tab-assessment-upload')!;
  assert(summativeUpload.classList.contains('unit-workbook-publish'), 'Summative uses the same upload panel styling as Assessment Instrument');
  assert(!summativeUpload.closest('.unit-custom-assessment-tab')?.classList.contains('card'), 'Summative is not wrapped in an extra generic card');
  assert(!document.querySelector('.unit-custom-assessment-tab .unit-custom-tab-content'), 'Summative does not show the generic Add tab content editor');
  assert(summativeUpload.querySelector('h2')?.textContent==='Create Summative Assessment', 'Summative uses the same Create/Replace heading behavior');
  const mainUpload = document.querySelector<HTMLElement>('.unit-workbook-publish:not(.custom-tab-assessment-upload)')!;
  for (const property of ['padding','borderWidth','borderRadius','boxShadow','backgroundColor','fontFamily','fontSize'] as const) {
    assert(getComputedStyle(summativeUpload)[property]===getComputedStyle(mainUpload)[property], `Summative panel matches Assessment Instrument: ${property}`);
  }
  const summativeTransfer = new DataTransfer(); summativeTransfer.items.add(new File(['%PDF-fixture'],'summative.pdf',{type:'application/pdf'}));
  state.finishConversion = undefined; finishAi = undefined;
  state.failAssessmentReadOnce = true;
  summativeInput.files = summativeTransfer.files; summativeInput.dispatchEvent(new Event('change',{bubbles:true}));
  await waitFor(()=>!!document.querySelector('.custom-tab-assessment-upload [role="alert"]'));
  assert(document.querySelector('.custom-tab-assessment-upload')?.textContent?.includes('summative.pdf'), 'A session failure keeps the selected PDF ready for retry');
  button('Retry reading PDF', document.querySelector('.custom-tab-assessment-upload')!).click();
  await waitFor(()=>!!state.finishConversion); state.finishConversion();
  await waitFor(()=>!!finishAi); finishAi!();
  const summativePanel = document.querySelector<HTMLElement>('.custom-tab-assessment-upload')!;
  await waitFor(()=>!!summativePanel.querySelector('.unit-guide-save'));
  assert(summativePanel.textContent?.includes('Retained activity'), 'Summative questions are extracted for review');
  assert(!readBuiltUnit('114074')!.content.editableDocuments?.some(item=>item.id==='custom-summative'), 'Review does not publish the assessment early');
  button('Publish Summative Assessment', summativePanel).click();
  await waitFor(()=>!!readBuiltUnit('114074')!.content.editableDocuments?.find(item=>item.id==='custom-summative')?.workbook);
  await waitFor(()=>!!document.querySelector('.assessment-section-heading'));
  assert(document.querySelector('.unit-custom-tab .lw-cover aside')?.textContent === 'SUMMATIVE ASSESSMENT' || [...document.querySelectorAll('.lw-cover aside')].some(cover=>cover.textContent==='SUMMATIVE ASSESSMENT'), 'Summative cover identifies the document as Summative Assessment');
  assert(document.querySelector('.lw-workbook-actions-copy strong')?.textContent === 'Summative Assessment tools', 'Summative document tools use its assessment type');
  const summative = readBuiltUnit('114074')!.content.editableDocuments!.find(item=>item.id==='custom-summative')!;
  assert(summative.workbook!.outcomes[0].assessmentSection==='summative', 'Summative content retains its assessment section');
  assert(summativeUpload.querySelector('h2')?.textContent==='Replace Summative Assessment', 'Published summative assessments use the replacement heading');
  assert(summative.sourceFile?.name==='summative.pdf', 'Original summative PDF is archived with its tab');
  assert(JSON.stringify(readBuiltUnit('114074')!.content.workbook)===mainAssessmentBefore, 'Publishing summative content preserves the main assessment');
  assert(readBuiltUnit('114074')!.files.sourceDocuments?.learnerWorkbook?.name===mainSourceBefore, 'Publishing preserves the main assessment PDF');
  assert(document.querySelector('.lw-question')?.textContent?.includes('Retained activity'), 'Summative assessment uses the same question tables');
  assert([...document.querySelectorAll<HTMLTextAreaElement>('.lw-document textarea')].some(input=>input.value==='Saved summative response'), 'Summative answers reload from their own storage');
  assert(document.querySelector<HTMLInputElement>('.lw-cover input')?.value==='Summative learner', 'Summative cover fields remain separate from the main assessment');
  renderSummative('Learner'); await tick(); await tick();
  assert(!document.querySelector('[aria-label="Upload Summative Assessment PDF"]'), 'Learners cannot replace summative content');
  assert(document.querySelector('.assessment-section-heading'), 'Learners see the published summative assessment');
  summativeRoot.unmount(); window.fetch = originalFetch;
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Assessment deletion, cancellation, durable storage, bundled fallback suppression and reupload; extraction and publication; tab progress retained; editable answers; other content and files preserved; learner controls restricted.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
