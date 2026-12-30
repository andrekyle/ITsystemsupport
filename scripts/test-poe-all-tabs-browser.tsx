import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { PoePage } from '../src/pages/Poe';
import { useDeliveryWorkflow, usePoeReviews } from '../src/store';
import { activeCourse, saveCourse } from '../src/data/courses';
import { POE_SECTIONS } from '../src/data/course';
import type { Profile, PoeDoc } from '../src/types';

const tick = () => new Promise(resolve => setTimeout(resolve, 100));
const assert = (ok: unknown, message: string) => { if (!ok) throw Error(message); };
const learner: Profile = {id: 'tab-learner', name: 'Tab Learner', role: 'Learner', cohortId: 'A', createdAt: '2026-12-30'};
const assessor: Profile = {...learner, id: 'tab-assessor', name: 'Tab Assessor', role: 'Assessor'};
const moderator: Profile = {...learner, id: 'tab-moderator', name: 'Tab Moderator', role: 'Moderator'};
let reviews: ReturnType<typeof usePoeReviews>;
let workflow: ReturnType<typeof useDeliveryWorkflow>;
function Harness({actor}: {actor: Profile}) {
  reviews = usePoeReviews();
  workflow = useDeliveryWorkflow();
  return <PoePage profile={actor} initialLearnerId={learner.id} />;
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
  localStorage.setItem('itss.profiles', JSON.stringify([learner, assessor, moderator]));
  saveCourse({...activeCourse(), learnerIds: [learner.id]});
  localStorage.setItem('itss.staff-assignments.shared', JSON.stringify(Object.fromEntries([assessor, moderator].map(actor => [actor.id, {
    courseIds: [activeCourse().id], learnerIds: [learner.id], courseAssignments: {[activeCourse().id]: {learnerIds: [learner.id], cohortRoles: {A: [actor.role]}}},
  }]))));
  await render(assessor);
  workflow.transition(assessor, learner.id, 'awaiting-assessment', undefined, [], 'Assessment', 'Ready');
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
    assert([...table.querySelectorAll('thead th')].map(th => th.textContent).join('|') === 'Item|Evidence', `${section.heading}: common columns`);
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
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: all six tabs share evidence tables, preview/download, persisted assessor decisions and moderator decisions';
}
test().catch(error => {document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error.stack || error);});
