import { createRoot } from 'react-dom/client';
import { OnboardingPage } from '../src/pages/Onboarding';
import { loadOnboardingPacks, persistOnboardingPacks } from '../src/lib/onboardingStorage';
import type { OnboardingPack } from '../src/store';
import type { Profile } from '../src/types';
import { qualificationPackCustomImage, qualificationTile } from '../src/lib/qualificationTile';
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
  assert(qualificationTile('SAQA ID 101321 Training & Development Practitioner').title === 'Training & Development Practitioner', 'Legacy SAQA ID prefixes are removed from titles');
  assert(qualificationTile('SAQA 102161 Office Administrator').saqaId === '102161', 'Legacy SAQA labels still work');
  assert(qualificationTile('Office Administrator', '102161').saqaId === '102161', 'Separate SAQA ID works with a plain title');
  assert(!qualificationTile('SAQA 102161 Office Administrator', '').saqaId, 'Explicitly clearing the ID suppresses legacy inference');
  const names = ['SAQA ID 118707 Software Developer', '118792 AI Software Developer', '110942 Supply Chain Practitioner Level 5',
    '67465 Business Administration Service Level 3', '49648 New Venture Creation Level 2', '57712 Generic Management Level 4', '66249 New Venture Creation Level 4'];
  const makePack = (name: string, id: number): OnboardingPack => ({
    id: String(id), name, audience: 'staff', by: 'Admin', byId: 'admin', createdAt: '2026-12-17',
    files: [{ id: 'file', name: 'Guide.pdf', type: 'application/pdf', size: 1, uploadedAt: '2026-12-17', by: 'Admin', byId: 'admin' }],
  });
  let packs = names.map(makePack);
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
    image.loading = 'eager'; image.src = BANNERS[source]; await image.decode();
    assert(image.naturalWidth > 0, 'Banner image decodes');
  }
  assert(document.querySelector('.ob-pack-copy')?.textContent?.includes('1 file'), 'Tiles retain file counts');
  assert(document.querySelector('.ob-pack-copy')?.textContent?.includes('Staff only'), 'Tiles retain audience labels');
  assert(document.querySelectorAll('.ob-pack-actions button').length === 14, 'Rename and delete actions remain available');
  assert(!document.querySelector('.ob-pack progress'), 'Pack cards do not invent progress');
  await document.fonts.ready;
  const headings = [...document.querySelectorAll<HTMLElement>('.qualification-pack-banner-copy > strong')];
  const typography = headings.map(heading => {
    const style = getComputedStyle(heading);
    return [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight, style.letterSpacing].join('|');
  });
  assert(new Set(typography).size === 1, 'Every banner title uses the same font family, size, weight, line height and spacing');
  assert(headings.every(heading => heading.scrollWidth <= heading.clientWidth + 1), 'Banner titles wrap without horizontal clipping');
  const columns = getComputedStyle(document.querySelector('.ob-pack-grid')!).gridTemplateColumns.split(' ').length;
  assert(columns === (innerWidth <= 680 ? 1 : innerWidth <= 1000 ? 2 : 3), 'Three desktop columns, two tablet columns and one mobile column');
  (document.querySelector('.ob-pack-open') as HTMLButtonElement).click();
  assert(navigated === '0', 'Opening a tile keeps the correct pack route');

  (document.querySelector('.ob-pack-actions button') as HTMLButtonElement).click();
  await until(() => !!document.querySelector('#pack-banner-title'));
  const saqaInput = document.querySelector<HTMLInputElement>('#pack-saqa-id')!;
  assert(saqaInput.value === '118707', 'Editor prefills the existing SAQA ID');
  assert(document.querySelector<HTMLInputElement>('#pack-name')!.value === 'Software Developer', 'Pack name is separate from the SAQA ID');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(saqaInput, '101321');
  saqaInput.dispatchEvent(new Event('input', { bubbles: true })); await tick();
  assert(document.querySelector('.pack-banner-preview .qualification-pack-banner-copy > span')!.textContent === 'SAQA 101321', 'Preview reflects the separate ID');
  const titleInput = document.querySelector<HTMLTextAreaElement>('#pack-banner-title')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(titleInput, 'End User Computing NQF 3');
  titleInput.dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => document.querySelectorAll('.pack-banner-preview strong > span').length === 2);
  const source = await (await fetch(BANNERS['/figures/qualifications/ai.webp'])).blob();
  const transfer = new DataTransfer();
  transfer.items.add(new File([source], 'replacement.webp', { type: 'image/webp' }));
  const imageInput = document.querySelector<HTMLInputElement>('#pack-banner-image')!;
  imageInput.files = transfer.files; imageInput.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => !!document.querySelector<HTMLImageElement>('.pack-banner-preview img')?.src.startsWith('data:image/'));
  const footer = document.querySelector('.ob-pack-modal .modal-actions')!.getBoundingClientRect();
  assert(footer.bottom <= innerHeight + 1 && footer.top >= 0, 'Tile editor save actions fit the viewport');
  const save = [...document.querySelectorAll<HTMLButtonElement>('.ob-pack-modal button')].find(button => button.textContent === 'Save changes')!;
  save.click();
  await until(() => !document.querySelector('.ob-pack-modal'));
  const savedTitle = document.querySelector('.qualification-pack-banner-copy > strong')!;
  assert(savedTitle.querySelectorAll('span').length === 2, 'Edited title displays on exactly two lines');
  assert([...savedTitle.querySelectorAll('span')].map(line => line.textContent).join(' ') === 'End User Computing NQF 3', 'No title text is clipped');
  assert(savedTitle.scrollWidth <= savedTitle.clientWidth + 1, 'Two-line title fits horizontally');
  packs = await loadOnboardingPacks();
  assert(packs[0].bannerTitle === 'End User Computing NQF 3' && packs[0].bannerImage?.startsWith('data:image/'), 'Image and text edits persist with the pack');
  assert(packs[0].files.length === 1 && packs[0].name === 'Software Developer' && packs[0].saqaId === '101321', 'Save preserves files and persists the clean name and separate ID');
  assert(document.querySelector('.qualification-pack-banner-copy > span')!.textContent === 'SAQA 101321', 'Saved tile shows the separate ID above the title');

  await persistOnboardingPacks([...packs, { ...makePack('Office Administrator', 7), saqaId: '102161', bannerTitle: 'SAQA 102161 Office Administrator' }]);
  window.dispatchEvent(new Event('onboarding-packs-updated'));
  await until(() => document.querySelectorAll('.qualification-pack-banner').length === 8);
  assert(document.querySelectorAll('.qualification-pack-banner-copy')[7].textContent?.includes('SAQA 102161'), 'Plain names receive the separately saved SAQA label');
  assert(document.querySelectorAll('.qualification-pack-banner-copy > strong')[7].getAttribute('aria-label') === 'Office Administrator', 'Custom titles do not duplicate the SAQA ID');
  assert(document.querySelectorAll('.qualification-pack-banner img')[7].getAttribute('src')?.endsWith('office-administrator-clean.webp'), 'Office Administrator receives its regenerated background');

  const replacementPacks = [
    { ...makePack('SAQA 102161 Office Administrator', 8), saqaId: '102161', bannerImage: 'data:image/png;base64,old-office' },
    { ...makePack('SAQA ID 101321 Training & Development Practitioner', 9), saqaId: '101321', bannerImage: 'data:image/png;base64,old-training' },
    { ...makePack('Contact Centre Manager 99687', 10), saqaId: '99687', bannerImage: 'data:image/png;base64,old-contact' },
  ];
  for (const pack of replacementPacks) {
    assert(!qualificationPackCustomImage(pack), 'Retired text-bearing images are replaced only for the selected qualifications');
    assert(qualificationPackCustomImage({ ...pack, bannerImageVersion: 1 }) === pack.bannerImage, 'Future custom image uploads remain supported');
  }
  assert(qualificationPackCustomImage({ name: 'Generic Management', bannerImage: 'other-custom' }) === 'other-custom', 'Other qualification images remain unchanged');
  await persistOnboardingPacks([...packs, { ...makePack('Office Administrator', 7), saqaId: '102161' }, ...replacementPacks]);
  window.dispatchEvent(new Event('onboarding-packs-updated'));
  await until(() => document.querySelectorAll('.qualification-pack-banner').length === 11);
  for (const [index, slug] of ['office-administrator-clean', 'training-development-clean', 'contact-centre-clean'].entries()) {
    const image = document.querySelectorAll<HTMLImageElement>('.qualification-pack-banner img')[8 + index];
    const path = image.getAttribute('src')!;
    assert(path.endsWith(`${slug}.webp`) && BANNERS[path], 'Each selected tile uses its clean subject-specific background');
    image.loading = 'eager'; image.src = BANNERS[path]; await image.decode();
    assert(image.naturalWidth > 0, 'Regenerated backgrounds load successfully');
  }
  assert(document.documentElement.scrollWidth <= innerWidth, 'Long qualification names fit the viewport');
  render('Learner'); await tick();
  assert(!document.querySelector('.qualification-pack-banner'), 'Staff-only packs remain hidden from learners');
  root.unmount();
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: qualification banners, two-line titles, editable images and text, saved customization, automatic new-upload tiles, permissions and responsive layout.';
}
test().catch(error => {
  document.body.dataset.result = 'failed';
  document.getElementById('result')!.textContent = String(error.stack ?? error);
});
