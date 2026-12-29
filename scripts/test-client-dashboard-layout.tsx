import { createRoot } from 'react-dom/client';
import { ClientDashboard } from '../src/components/ClientDashboard';
import { UNIT_ACTIVITIES } from '../src/types';
import type { ClientCurriculum, ClientDashboardData, ClientLearner } from '../src/lib/clientPortal';
import '../src/styles.css';
import '../src/pages/client-portal.css';
import '../src/design-system.css';

const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
const root = createRoot(document.getElementById('fixture')!);
const now = new Date();
const month = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const start = new Date(now.getTime() - 180 * 86400000).toISOString().slice(0, 10);
const end = new Date(now.getTime() + 180 * 86400000).toISOString().slice(0, 10);
const cohort: ClientLearner[] = ['Anele Khanyile', 'Nomsa Dlamini'].map((name, index) => ({ learner_ref: `learner-${index}`, name,
  programme: 'IT Systems Support', status: 'Active', start_date: start, end_date: end }));
const modules = [{ id: 'm1', name: 'Network fundamentals', units: [{ us: '114059' }, { us: '114060' }] },
  { id: 'm2', name: 'Practical application', units: [{ us: '114061' }] }];
const learners = cohort.map((learner, index) => ({ learner_ref: learner.learner_ref, name: learner.name,
  progress: { units: Object.fromEntries(modules.flatMap(module => module.units).map(unit => [unit.us,
    { activities: Object.fromEntries(UNIT_ACTIVITIES.map(activity => [activity, index === 0])) }])) } }));
const data: ClientDashboardData = { learners, attendance: [month(now), month(previous)].map(key => ({ date: `${key}-01`,
  signer_count: 4, rows: { 'learner-0': { name: 'Anele', surname: 'Khanyile' }, archived1: {}, archived2: {}, archived3: {} } })) };
const curriculum: ClientCurriculum = { course_id: 'itss', title: 'IT Systems Support', modules, learners };
async function render(scenario: 'empty' | 'populated') {
  root.render(<main className="client-portal"><div className="client-content"><div className="client-main-panels">
    <ClientDashboard key={scenario} data={scenario === 'empty' ? { learners: [], attendance: [] } : data}
      cohort={scenario === 'empty' ? [] : cohort} curriculum={scenario === 'empty' ? null : curriculum} />
  </div></div></main>);
  await tick();
}
const findButton = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === text);
async function test() {
  await render('empty');
  assert(!document.querySelector('.client-donut'), 'Empty dashboard does not show placeholder charts');
  assert(document.querySelector('.client-team-empty')?.textContent?.includes('No team members yet'), 'Empty team has a useful explanation');
  assert(!document.querySelector('.client-dashboard-grid')?.textContent?.includes('?'), 'Missing data never appears as question marks');
  assert(document.querySelector('.client-dashboard-heading')?.textContent?.includes('0 members'), 'Published member count stays accurate');
  findButton('View attendance')!.click(); await tick();
  assert(document.querySelector('[role="dialog"]')?.textContent?.includes('No attendance registers'), 'Empty attendance detail remains available');
  findButton('Close')!.click(); await tick();
  await render('populated');
  assert(document.querySelectorAll('.client-donut').length === 2, 'Recorded attendance and results show their charts');
  assert([...document.querySelectorAll('.client-donut strong')].every(value => value.textContent === '50%'), 'Real attendance and on-track rates remain accurate');
  const search = document.querySelector<HTMLInputElement>('[aria-label="Search team by name or programme"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'No matching person');
  search.dispatchEvent(new Event('input', { bubbles: true })); await tick();
  assert(document.querySelector('.client-team-empty')?.textContent?.includes('No matching team members'), 'Search has a distinct no-match state');
  findButton('Clear search')!.click(); await tick();
  assert(search.value === '' && document.querySelector('.client-team-qualifications details'), 'Clear search restores the published team');
  document.querySelector<HTMLElement>('.client-team-qualifications summary')!.click(); await tick();
  assert(document.querySelectorAll('.client-team-table-wrap tbody tr').length === 2, 'Team table retains both learners');
  const monthTrigger = document.querySelector<HTMLButtonElement>('.client-month-trigger')!;
  monthTrigger.click(); await tick();
  document.querySelectorAll<HTMLButtonElement>('.client-month-menu [role="option"]')[1].click(); await tick();
  assert(!document.querySelector('.client-month-menu') && monthTrigger.textContent?.includes(previous.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), 'Month selection still works');
  findButton('View submission status')!.click(); await tick();
  assert(document.querySelector('[role="dialog"]')?.textContent?.includes('Learner submission progress'), 'Learner detail still opens');
  findButton('Close')!.click(); await tick();
  assert(document.documentElement.scrollWidth <= innerWidth, 'Dashboard fits the viewport');
  (window as any).previewDashboard = render;
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: empty states, real rates, member search, month selection, detail views and responsive layout';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
