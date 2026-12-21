import { createRoot } from 'react-dom/client';
import { StudentsPage } from '../src/pages/People';
import { EditingProvider } from '../src/components/EditingSidebar';
import { enrolCourseLearners } from '../src/lib/courseEnrolment';
import type { Profile } from '../src/types';
import '../src/styles.css';
import '../src/design-system.css';

const viewer: Profile = { id: 'photo-owner', name: 'Owner', role: 'Super User', createdAt: '2026-01-01' };
const targets: Profile[] = ['Admin', 'Facilitator', 'Learner'].map(role => ({
  id: `photo-${role}`, name: `Test ${role}`, role: role as Profile['role'], createdAt: '2026-01-01',
}));
localStorage.setItem('itss.profiles', JSON.stringify([viewer, ...targets]));
enrolCourseLearners(targets.filter(profile => profile.role === 'Learner'));
const root = createRoot(document.getElementById('fixture')!);
const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
function saved(id: string): Profile { return JSON.parse(localStorage.getItem('itss.profiles')!).find((p: Profile) => p.id === id); }
async function show(target: Profile, actor = viewer) {
  root.render(<EditingProvider><StudentsPage key={`${target.id}-${actor.role}`} profile={actor}
    route={{ page: 'students', studentId: target.id }} navigate={() => {}} /></EditingProvider>);
  await tick(); await tick();
}
async function upload(file: File) {
  const input = document.querySelector<HTMLInputElement>('[aria-label="Upload profile picture"]');
  assert(input, 'Super User can upload pictures');
  const files = new DataTransfer(); files.items.add(file); input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await tick(); await tick();
}
async function picture(colour: string) {
  const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 24;
  const context = canvas.getContext('2d')!; context.fillStyle = colour; context.fillRect(0, 0, 32, 24);
  const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'));
  return new File([blob], 'photo.png', { type: 'image/png' });
}
async function test() {
  const red = await picture('red'); const blue = await picture('blue');
  for (const target of targets) {
    await show(target);
    await upload(red);
    const first = saved(target.id).avatar;
    assert(first?.startsWith('data:image/jpeg;base64,'), `${target.role} picture saved`);
    assert(document.querySelector('.profile-head img')?.getAttribute('src') === first, 'Saved picture is displayed');
    await upload(blue);
    const second = saved(target.id).avatar;
    assert(second && second !== first, 'Replacement picture saved');
    await upload(new File(['invalid'], 'not-an-image.txt', { type: 'text/plain' }));
    assert(saved(target.id).avatar === second, 'Invalid upload preserves saved picture');
    assert(document.querySelector('.profile-avatar-editor [role="alert"]'), 'Invalid upload reports an error');
    document.querySelector<HTMLButtonElement>('.profile-avatar-remove')!.click();
    await tick(); await tick();
    assert(!saved(target.id).avatar, 'Picture removal is persisted');
    assert(!document.querySelector('.profile-head img'), 'Removal restores initials');
  }
  assert(!saved(viewer.id).avatar, 'Editing another user never changes the viewer picture');
  await show(targets[0], { ...viewer, role: 'Admin' });
  assert(!document.querySelector('.profile-avatar-editor'), 'Other roles do not receive super-user picture controls');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Super User adds, replaces and removes learner/staff/admin pictures; invalid files preserve saved pictures; other roles have no controls.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
