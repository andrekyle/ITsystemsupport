import { createRoot } from 'react-dom/client';
import { OnboardingPage } from '../src/pages/Onboarding';
import { persistOnboardingPacks } from '../src/lib/onboardingStorage';
import type { OnboardingPack } from '../src/store';
import type { Profile } from '../src/types';
import '../src/styles.css';

declare const BANNERS: Record<string, string>;
const tick = () => new Promise(resolve => setTimeout(resolve, 40));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
async function until(check: () => boolean) {
  for (let i = 0; i < 100; i++) { if (check()) return; await tick(); }
  throw Error('Timed out waiting for qualification tiles');
}
async function test() {
  localStorage.clear();
  const names = ['118707 Software Developer', '118792 AI Software Developer', '110942 Supply Chain Practitioner Level 5',
    '67465 Business Administration Service Level 3', '49648 New Venture Creation Level 2', '57712 Generic Management Level 4', '66249 New Venture Creation Level 4'];
  const makePack = (name: string, id: number): OnboardingPack => ({
    id: String(id), name, audience: 'staff', by: 'Admin', byId: 'admin', createdAt: '2026-12-17',
    files: [{ id: 'file', name: 'Guide.pdf', type: 'application/pdf', size: 1, uploadedAt: '2026-12-17', by: 'Admin', byId: 'admin' }],
  });
  const packs = names.map(makePack);
  await persistOnboardingPacks(packs);
  const root = createRoot(document.getElementById('fixture')!);
  let navigated = '';
  const render = (role: Profile['role']) => root.render(<OnboardingPage
    profile={{ id: 'admin', name: 'Admin', role, createdAt: '' }} route={{ page: 'onboarding' }}
    navigate={route => { navigated = route.packId ?? ''; }} />);
  render('Super User');
  await until(() => document.querySelectorAll('.qualification-pack-banner').length === 7);
  const images = [...document.querySelectorAll<HTMLImageElement>('.qualification-pack-banner img')];
  assert(new Set(images.map(image => image.getAttribute('src'))).size === 7, 'Existing qualifications get distinct subject artwork');
  for (const image of images) {
    const source = image.getAttribute('src')!;
    assert(BANNERS[source], `Missing saved banner asset: ${source}`);
    image.src = BANNERS[source]; await image.decode();
    assert(image.naturalWidth > 0, 'Banner image decodes');
  }
  assert(document.querySelector('.ob-pack-copy')?.textContent?.includes('1 file'), 'Tiles retain file counts');
  assert(document.querySelector('.ob-pack-copy')?.textContent?.includes('Staff only'), 'Tiles retain audience labels');
  assert(document.querySelectorAll('.ob-pack-actions button').length === 14, 'Rename and delete actions remain available');
  assert(!document.querySelector('.ob-pack progress'), 'Pack cards do not invent progress');
  const columns = getComputedStyle(document.querySelector('.ob-pack-grid')!).gridTemplateColumns.split(' ').length;
  assert(columns === (innerWidth <= 680 ? 1 : 2), 'Two desktop columns and one mobile column');
  (document.querySelector('.ob-pack-open') as HTMLButtonElement).click();
  assert(navigated === '0', 'Opening a tile keeps the correct pack route');

  await persistOnboardingPacks([...packs, makePack('999999 Newly uploaded qualification', 7)]);
  window.dispatchEvent(new Event('onboarding-packs-updated'));
  await until(() => document.querySelectorAll('.qualification-pack-banner').length === 8);
  assert(document.querySelectorAll('.qualification-pack-banner-copy')[7].textContent?.includes('SAQA 999999'), 'New uploads automatically receive a labelled tile');
  assert(document.querySelectorAll('.qualification-pack-banner img')[7].getAttribute('src')?.endsWith('management.webp'), 'Unknown subjects receive a general professional banner');
  assert(document.documentElement.scrollWidth <= innerWidth, 'Long qualification names fit the viewport');
  render('Learner'); await tick();
  assert(!document.querySelector('.qualification-pack-banner'), 'Staff-only packs remain hidden from learners');
  root.unmount();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: seven qualification banners, automatic new-upload tiles, file details, permissions, navigation, actions and responsive layout.';
}
test().catch(error => {
  document.body.dataset.result = 'failed';
  document.getElementById('result')!.textContent = String(error.stack ?? error);
});
