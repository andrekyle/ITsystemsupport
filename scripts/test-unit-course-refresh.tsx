import { createRoot } from 'react-dom/client';
import { UnitPage } from '../src/pages/Course';
import { activeCourse, courseStorageKey } from '../src/data/courses';
import '../src/styles.css';

const tick = () => new Promise(resolve => setTimeout(resolve, 150));
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
async function test() {
  const course = structuredClone(activeCourse());
  const key = courseStorageKey(course.id);
  const added = { ...course.modules[0].units[0], us: '999999', title: 'Newly synchronised unit' };
  course.modules[0].units.push(added);
  // Course.tsx and its old static catalogue have already been imported.
  localStorage.setItem(key, JSON.stringify(course));
  const fixture = document.getElementById('fixture')!;
  const root = createRoot(fixture);
  const navigations: string[] = [];
  const navigate = (route: { page: string }) => { navigations.push(route.page); };
  const render = (unitId: string) => root.render(<UnitPage unitId={unitId}
    profile={{ id: 'catalogue-admin', name: 'Admin', role: 'Admin' } as any}
    progress={{ units: {} }} toggleActivity={() => {}} saveQuizResult={() => {}}
    setLogbookField={() => {}} setLogbookFields={() => {}} saveExerciseResult={() => {}} navigate={navigate} />);
  render(added.us); await tick(); await tick();
  assert(fixture.textContent?.includes(added.title), 'Unit added after startup opens from the current catalogue');
  assert(!navigations.length, 'Valid newly added unit is not redirected');
  added.title = 'Updated unit title';
  localStorage.setItem(key, JSON.stringify(course));
  window.dispatchEvent(new StorageEvent('storage', { key }));
  await tick();
  assert(fixture.textContent?.includes(added.title), 'Mounted unit observes cloud catalogue updates');
  course.modules[0].units = course.modules[0].units.filter(unit => unit.us !== added.us);
  localStorage.setItem(key, JSON.stringify(course));
  window.dispatchEvent(new StorageEvent('storage', { key }));
  await tick();
  assert(navigations.at(-1) === 'course', 'Removed unit returns to My Course');
  assert(!fixture.textContent?.includes('Unit standard not found'), 'No dead-end screen');
  render(course.modules[0].units[0].us); await tick();
  assert(fixture.textContent?.includes(course.modules[0].units[0].title), 'A valid unit opens after a missing unit without hook errors');
  root.unmount();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: late catalogue updates, live unit changes, stale-link recovery and safe remounting.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
