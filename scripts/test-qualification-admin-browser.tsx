import { createRoot } from 'react-dom/client';
import { OnboardingPage } from '../src/pages/Onboarding';
import { loadOnboardingPacks, persistOnboardingPacks } from '../src/lib/onboardingStorage';
import type { Profile, Route } from '../src/types';
import '../src/styles.css';

const tick = () => new Promise(resolve => setTimeout(resolve, 30));
const assert = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const until = async (check: () => unknown) => {
  for (let i = 0; i < 150; i++) { if (await check()) return; await tick(); }
  throw new Error(`Timed out: ${document.body.textContent}`);
};
function click(text: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === text);
  assert(button, `Missing ${text}`); button!.click();
}
async function test() {
  localStorage.clear();
  await persistOnboardingPacks([]);
  const root = createRoot(document.getElementById('fixture')!);
  const admin: Profile = { id: 'admin', name: 'Administrator', role: 'Admin', staffRoles: [], createdAt: '2026-12-10' };
  let destination: Route | undefined;
  root.render(<OnboardingPage profile={admin} route={{ page: 'onboarding' }} navigate={route => { destination = route; }} />);
  await until(() => document.querySelector('.ob-toolbar-actions'));
  click('Upload pack'); await tick();
  const directory = document.querySelector<HTMLInputElement>('.ob-upload-modal input[webkitdirectory]')!;
  assert(directory, 'Admin can upload an entire qualification folder');
  const transfer = new DataTransfer();
  const file = new File(['Legacy qualification learning material'], 'Guide.txt', { type: 'text/plain' });
  Object.defineProperty(file, 'webkitRelativePath', { value: '67465 Business Administration/Module 1/8968_1/Guide.txt' });
  transfer.items.add(file); directory.files = transfer.files;
  directory.dispatchEvent(new Event('change', { bubbles: true })); await tick();
  click('Upload 1 file');
  await until(() => destination?.packId);
  const saved = (await loadOnboardingPacks()).find(pack => pack.id === destination!.packId);
  assert(saved?.name === '67465 Business Administration', 'Qualification folder name is retained');
  assert(saved?.files[0].relativePath === 'Module 1/8968_1/Guide.txt', 'Upload preserves module and legacy unit folders');
  assert(saved?.files[0].byId === admin.id && saved.files[0].data?.startsWith('data:'), 'Admin file contents and author are saved');
  await until(() => !document.querySelector('.ob-upload-modal'));
  root.render(<OnboardingPage profile={admin} route={destination!} navigate={() => {}} />);
  await tick();
  click('Create course'); await tick();
  assert(document.querySelector('.course-creator-modal'), 'Admin can open course creation on this viewport');
  const trigger = document.querySelector<HTMLButtonElement>('.course-pack-field .nice-select-btn')!;
  assert(trigger.textContent?.includes(saved!.name), 'Creating from an uploaded pack preselects that qualification');
  trigger.click(); await tick();
  const option = [...document.querySelectorAll<HTMLElement>('[role=option]')].find(option => option.textContent?.includes(saved!.name));
  assert(option, 'Newly uploaded qualification is available for creating a course');
  option!.click(); await tick();
  assert(trigger.getAttribute('aria-expanded') === 'false', 'Qualification selection closes');
  const read = [...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Read qualification pack');
  assert(read && !read.disabled, 'Admin can start importing the uploaded qualification');
  click('Cancel'); await tick();
  for (const role of ['Learner', 'Facilitator', 'Super User'] as const) {
    root.render(<OnboardingPage profile={{ ...admin, role }} route={{ page: 'onboarding' }} navigate={() => {}} />);
    await tick();
    const create = [...document.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Create course');
    assert(create === (role === 'Super User'), `${role} course creation permissions`);
    if (role === 'Learner') assert(![...document.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Upload pack'), 'Learners cannot upload qualifications');
  }
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: Admin folder upload, durable pack contents, author, module hierarchy, course creation entry, uploaded pack selection and role restrictions.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
