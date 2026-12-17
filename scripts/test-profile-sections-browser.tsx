import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProfilePage } from "../src/pages/People";
import { EMPTY_ENROLMENT } from "../src/components/EnrolmentForm";
import type { Profile } from "../src/types";
import "../src/styles.css";

let current: Profile = { id: "settings-test", name: "Noa Brooks", role: "Facilitator", createdAt: "2026-01-01", enrolment: { ...EMPTY_ENROLMENT, firstNames: "Noa", surname: "Brooks", employer: "Harborline" } };
function Fixture() {
  const [profile, setProfile] = useState(current);
  return <ProfilePage profile={profile} onUpdateProfile={patch => { current = { ...current, ...patch }; setProfile(current); }} />;
}
createRoot(document.getElementById("fixture")!).render(<Fixture />);
const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(value: unknown, message: string) { if (!value) throw Error(message); }
async function click(scope: string, label: string) {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>(`${scope} button`)).find(button => button.textContent?.trim() === label);
  assert(button && !button.disabled, `${label} must be available`);
  button!.click(); await tick();
}
async function fill(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true })); await tick();
}
async function test() {
  await tick();
  const profileInput = document.getElementById('profile-full-name')!.getBoundingClientRect();
  for (const value of document.querySelectorAll('.profile-enrolment-summary .enrol-detail-value')) {
    const bounds = value.getBoundingClientRect();
    assert(Math.abs(bounds.left - profileInput.left) < 2 && Math.abs(bounds.right - profileInput.right) < 2, 'Saved enrolment boxes must align with profile inputs');
  }
  await click('.profile-enrolment-settings', 'Edit details');
  const grid = document.querySelector('.profile-enrolment-settings .enrol-grid')!.getBoundingClientRect();
  const fields = Array.from(document.querySelectorAll<HTMLElement>('.profile-enrolment-settings .enrol-grid > .field'));
  const controls = fields.map(field => field.querySelector<HTMLElement>('input:not([type="hidden"]), .nice-select')!.getBoundingClientRect());
  for (const field of fields) {
    assert(Math.abs(field.getBoundingClientRect().width - grid.width) < 2, 'Every enrolment row must span the full form width');
  }
  for (const control of controls) {
    assert(Math.abs(control.left - controls[0].left) < 2, 'All enrolment inputs and dropdowns must align');
  }
  for (const heading of document.querySelectorAll('.profile-enrolment-settings .enrol-head')) {
    assert(Math.abs(heading.getBoundingClientRect().width - grid.width) < 2, 'Section headings must span the full form width');
  }
  await fill('en-employer', 'Unsaved');
  await click('#profile-enrol-edit', 'Cancel');
  assert(current.enrolment?.employer === 'Harborline', 'Enrolment cancel must preserve data');
  await click('.profile-enrolment-settings', 'Edit details');
  await fill('en-employer', 'Updated employer');
  await click('#profile-enrol-edit', 'Save changes');
  assert(current.enrolment?.employer === 'Updated employer', 'Enrolment save must persist');
  document.getElementById('profile-tab-security')!.click(); await tick();
  await fill('set-pw', 'New-password-123');
  await fill('confirm-pw', 'Mismatch');
  await click('#profile-panel-security', 'Save changes');
  assert(document.querySelector('#profile-panel-security [role="alert"]')?.textContent?.includes('do not match'), 'Mismatched passwords must be rejected');
  await click('#profile-panel-security', 'Cancel');
  assert(!(document.getElementById('set-pw') as HTMLInputElement).value, 'Password cancel clears draft');
  await fill('set-pw', 'New-password-123');
  await fill('confirm-pw', 'New-password-123');
  await click('#profile-panel-security', 'Save changes');
  for (let i = 0; i < 50 && !current.passwordHash; i++) await tick();
  await tick(); // Allow React to render the saved password and clear the busy state.
  assert(current.passwordHash && current.passwordHash !== 'New-password-123', 'Password must be hashed and saved');
  await click('#profile-panel-security', 'Remove password');
  assert(!current.passwordHash, 'Local password removal must work');
  document.getElementById('profile-tab-signature')!.click(); await tick();
  await click('#profile-panel-signature', 'Draw');
  assert(document.querySelector('.signature-draw-canvas'), 'Draw opens signature canvas');
  await click('.signature-draw-modal', 'Cancel');
  assert(!document.querySelector('.signature-draw-canvas'), 'Cancel closes drawing');
  const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 80;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 200, 80); ctx.fillStyle = 'black'; ctx.fillText('Noa', 20, 40);
  const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'));
  async function upload() {
    const transfer = new DataTransfer(); transfer.items.add(new File([blob], 'signature.png', { type: 'image/png' }));
    const input = document.querySelector<HTMLInputElement>('.profile-signature-pad input[type="file"]')!;
    input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 40 && !document.querySelector('.profile-signature-pad img'); i++) await tick();
  }
  await upload();
  assert(!current.signatureImage, 'Signature upload must remain a draft');
  await click('#profile-panel-signature .profile-settings-footer', 'Cancel');
  assert(!document.querySelector('.profile-signature-pad img'), 'Signature cancel clears preview');
  await upload();
  await click('#profile-panel-signature .profile-settings-footer', 'Save changes');
  assert(current.signatureImage?.startsWith('data:image/'), 'Signature save persists image');
  assert(document.documentElement.scrollWidth <= window.innerWidth, 'Profile fits viewport');
  document.body.dataset.result = 'passed';
  document.getElementById('result')!.textContent = 'PASS: enrolment edit/cancel/save, password validation/cancel/save/remove, signature draw/upload/cancel/save, responsive width.';
}
test().catch(error => { document.body.dataset.result = 'failed'; document.getElementById('result')!.textContent = String(error); });
