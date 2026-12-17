import { createRoot } from 'react-dom/client';
import { CommunityPage } from '../src/pages/Community';
import { getCourses, courseStorageKey } from '../src/data/courses';
import type { Profile } from '../src/types';

const tick = () => new Promise(resolve => setTimeout(resolve, 100));
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

async function test() {
  localStorage.clear();
  const [first, second] = getCourses();
  assert(first && second, 'Two qualifications are available');
  const learner = (id: string, name: string, cloudUserId: string): Profile => ({
    id, name, cloudUserId, role: 'Learner', cohortId: 'same-cohort', createdAt: '',
  });
  const outside = learner('outside', 'Other qualification learner', 'outside-account');
  const inside = learner('inside', 'Selected qualification learner', 'inside-account');
  const alias = learner('cloud-copy', 'Enrolled by account ID', 'alias-account');
  const unknown = learner('unknown', 'Unenrolled learner', 'unknown-account');
  (window as any).leaderboardFixture = [outside, inside, alias, unknown]
    .map((profile, index) => ({ profile, xp: 400 - index * 100 }));
  localStorage.setItem(courseStorageKey(first.id), JSON.stringify({ ...first, learnerIds: [inside.id, alias.cloudUserId] }));
  localStorage.setItem(courseStorageKey(second.id), JSON.stringify({ ...second, learnerIds: [outside.id] }));
  localStorage.setItem('itss.activeCourse', first.id);
  const fixture = document.getElementById('fixture')!;
  const root = createRoot(fixture);
  const render = (role: 'Super User' | 'Admin') => root.render(<CommunityPage
    profile={{ id: 'admin', name: 'Admin', role, createdAt: '' }} navigate={() => {}} />);
  for (const role of ['Super User', 'Admin'] as const) {
    render(role);
    await tick(); await tick();
    const rows = [...fixture.querySelectorAll('.leaderboard li')];
    assert(rows.length === 2, `${role} sees only enrolled learners`);
    assert(rows[0].textContent?.includes(inside.name), 'Excluded higher XP does not affect the first rank');
    assert(rows[0].querySelector('.rank')?.textContent === '1', 'Ranking starts at one after filtering');
    assert(rows[1].textContent?.includes(alias.name), 'Enrolment matches cloud account aliases');
  }
  localStorage.setItem('itss.activeCourse', second.id);
  render('Super User'); await tick();
  assert(fixture.querySelectorAll('.leaderboard li').length === 1, 'Switching qualification updates the roster');
  assert(fixture.querySelector('.leaderboard')?.textContent?.includes(outside.name), 'Switched qualification shows its own learner');
  localStorage.setItem(courseStorageKey(second.id), JSON.stringify({ ...second, learnerIds: [] }));
  render('Admin'); await tick();
  assert(!fixture.querySelector('.leaderboard li'), 'An empty qualification does not fall back to all learners');
  root.unmount();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: cloud leaderboard qualification isolation, admin roles, account aliases, ranks, qualification switching and empty rosters.';
}
test().catch(error => {
  document.body.dataset.result = 'failed';
  document.getElementById('result')!.textContent = String(error);
});
