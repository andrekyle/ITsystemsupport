import { createRoot } from 'react-dom/client';
import { ProgressPage } from '../src/pages/Dashboard';
import { MODULES, TOTAL_UNITS } from '../src/data/course';
import { activeCourseId } from '../src/data/courses';
import { enrolCourseLearners } from '../src/lib/courseEnrolment';
import { courseScopedKey } from '../src/lib/courseScope';
import { ASSIGNMENTS_KEY, type StaffAssignments } from '../src/lib/assignments';
import { aggregateCohortProgress, cohortProgressRecords } from '../src/lib/cohortProgress';
import { UNIT_ACTIVITIES, type Profile, type ProgressState } from '../src/types';
import type { CloudLearnerData } from '../src/lib/directory';
import '../src/styles.css';
import '../src/design-system.css';

function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
const tick = () => new Promise(resolve => setTimeout(resolve, 100));
const person = (id: string, role: Profile['role'], cohortId = ''): Profile => ({ id, name: id, role, cohortId, createdAt: '2026-01-01' });
const staff = person('Assigned staff', 'Facilitator');
const owner = person('Installation owner', 'Super User');
const complete = person('Completed learner', 'Learner', 'A');
const empty = person('New learner', 'Learner', 'B');
const other = person('Other staff learner', 'Learner', 'A');
const notEnrolled = person('Different qualification learner', 'Learner', 'A');
const profiles = [staff, owner, complete, empty, other, notEnrolled];
const completed: ProgressState = { units: Object.fromEntries(MODULES.flatMap(module => module.units.map(unit => [unit.us,
  { activities: Object.fromEntries(UNIT_ACTIVITIES.map(activity => [activity, true])) }])))};
localStorage.setItem('itss.profiles', JSON.stringify(profiles));
for (const profile of [staff, owner, complete, other, notEnrolled]) localStorage.setItem(courseScopedKey(`itss.progress.${profile.id}`), JSON.stringify(completed));
enrolCourseLearners([complete, empty, other]);
const assignments: StaffAssignments = { [staff.id]: { courseIds: [activeCourseId()], learnerIds: [other.id],
  courseAssignments: { [activeCourseId()]: { learnerIds: [complete.id, empty.id, notEnrolled.id] },
    'different-qualification': { learnerIds: [other.id] } } } };
localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(assignments));
const root = createRoot(document.getElementById('fixture')!);
async function render(profile: Profile) {
  root.render(<ProgressPage key={profile.id + profile.role} profile={profile} progress={completed} navigate={() => {}} />);
  await tick(); await tick();
}
async function test() {
  const records = cohortProgressRecords(staff, profiles, null, assignments, {});
  const summary = aggregateCohortProgress(records);
  assert(summary.count === 2 && summary.overall === .5, 'Only assigned enrolled learners contribute; personal staff progress excluded');
  assert(summary.completed === TOTAL_UNITS && summary.credits === 0, 'Unit totals aggregate learners; ticks do not award credits');
  assert(Object.values(summary.units).every(unit => unit.completed === 1 && unit.notStarted === 1 && unit.average === .5), 'Per-unit counts use learner denominator');
  assert(cohortProgressRecords(staff, profiles, null, {}, {}).length === 0, 'No assignment does not expose all learners');
  assert(cohortProgressRecords(staff, profiles, null, { [staff.id]: { courseIds: ['different-qualification'], learnerIds: [other.id], courseAssignments: { 'different-qualification': { learnerIds: [other.id] } } } }, {}).length === 0, 'Other qualifications never leak into active qualification');
  assert(cohortProgressRecords(owner, profiles, null, assignments, {}).length === 3, 'Super User sees all enrolled learners, never staff or other qualifications');
  const alias = { ...empty, id: 'cloud-new-learner', cloudUserId: 'cloud-owner' };
  const cloud = { profiles: [alias], owners: { [alias.id]: 'cloud-owner' }, progress: { [alias.id]: completed }, poe: {} } as CloudLearnerData;
  const cloudRecords = cohortProgressRecords(staff, profiles, cloud, assignments, {});
  assert(cloudRecords.length === 2 && aggregateCohortProgress(cloudRecords).overall === 1, 'Cloud evidence is reconciled without counting alias twice');
  assert(aggregateCohortProgress([]).overall === 0, 'Empty cohort avoids NaN');
  await render(staff);
  assert(document.querySelector('h1')?.textContent === 'Cohort progress', 'Staff sees cohort heading');
  assert(document.querySelector('[aria-label="Cohort progress summary"]')?.textContent?.includes('50%'), 'Staff UI displays learner average');
  assert(!document.querySelector('[aria-label="Learner progress"]')?.textContent?.includes(other.name), 'Unassigned learner hidden');
  document.querySelector<HTMLButtonElement>('[aria-label="Progress cohort"]')!.click(); await tick();
  const cohortOption = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(option => option.textContent?.trim() === 'A');
  assert(cohortOption, 'Cohort filter includes assigned cohort'); cohortOption.click(); await tick();
  assert(document.querySelector('[aria-label="Cohort progress summary"]')?.textContent?.includes('100%'), 'Cohort filter recalculates summary');
  assert(!document.querySelector('[aria-label="Learner progress"]')?.textContent?.includes(empty.name), 'Cohort filter restricts learner rows');
  assert(document.documentElement.scrollWidth <= innerWidth, 'Page fits viewport; tables scroll inside their containers');
  await render(owner);
  assert(document.querySelector('[aria-label="Cohort progress summary"]')?.textContent?.includes('3 learners'), 'Super User UI shows cohort totals');
  for (const role of ['Assessor', 'Moderator'] as const) {
    await render({ ...staff, role });
    assert(document.querySelector('h1')?.textContent === 'Cohort progress', `${role} gets cohort view`);
  }
  await render(person('Unassigned staff', 'Facilitator'));
  assert(document.body.textContent?.includes('No qualifications have been assigned'), 'Staff with no assignments sees an empty state');
  assert(!document.querySelector('[aria-label="Cohort progress summary"]'), 'Unassigned staff never sees personal progress as cohort data');
  await render(complete);
  assert(document.querySelector('h1')?.textContent === 'My progress', 'Learner retains personal progress');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: assignment and qualification isolation, cloud aliases, cohort filters, staff/admin totals, learner view and responsive layout.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
