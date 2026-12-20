import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProfileSettings } from "../src/components/ProfileSettings";
import { EMPTY_ENROLMENT } from "../src/components/EnrolmentForm";
import type { Profile } from "../src/types";
import '../src/design-system.css';

let saved: Partial<Profile> | undefined;
let finishSave: (() => void) | undefined;
let saveCalls = 0;
function Fixture() {
  const [profile, setProfile] = useState<Profile>({ id: "profile-test", name: "Noa Brooks", role: "Super User", createdAt: "2026-01-01", enrolment: { ...EMPTY_ENROLMENT, firstNames: "Noa", surname: "Brooks", employer: "Harborline Systems", idNumber: "keep-existing-data" } });
  return <ProfileSettings profile={profile} onUpdateProfile={async patch => {
    saveCalls++;
    await new Promise<void>(resolve => { finishSave = resolve; });
    saved = patch; setProfile(current => ({ ...current, ...patch }));
  }} />;
}
createRoot(document.getElementById("fixture")!).render(<Fixture />);
const tick = () => new Promise(resolve => setTimeout(resolve, 50));
function assert(value: unknown, message: string) { if (!value) throw Error(message); }
async function fill(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
}
async function test() {
  await tick();
  await fill("profile-settings-employer", "Draft company");
  assert(!(document.getElementById("profile-settings-cohort") as HTMLInputElement).readOnly, "Admin cohort must allow typing");
  await fill("profile-settings-cohort", "Draft cohort");
  assert(!saved, "Typing must not persist changes");
  Array.from(document.querySelectorAll("button")).find(button => button.textContent?.includes("Cancel"))!.click();
  await tick();
  assert((document.getElementById("profile-settings-employer") as HTMLInputElement).value === "Harborline Systems", "Cancel restores saved values");
  assert((document.getElementById("profile-settings-cohort") as HTMLInputElement).value === "", "Cancel restores unassigned cohort");
  await fill("profile-settings-cohort", "  ITSS-2026  ");
  await fill("profile-full-name", "Noa Louise Brooks");
  await fill("profile-settings-cellphone", "+27 82 123 4567");
  document.querySelector<HTMLButtonElement>(".profile-settings-save")!.click();
  await tick();
  const savingButton = document.querySelector<HTMLButtonElement>(".profile-settings-save")!;
  assert(savingButton.disabled && savingButton.getAttribute("aria-busy") === "true", "Save is disabled and exposes busy state while pending");
  assert(savingButton.textContent?.includes("Saving") && savingButton.querySelector('.action-spinner'), "Save shows progress label and spinner");
  savingButton.click();
  assert(saveCalls === 1, "Busy button must prevent duplicate saves");
  finishSave!();
  await tick();
  assert(saved?.name === "Noa Louise Brooks", "Save updates name");
  assert(saved?.cohortId === "ITSS-2026", "Save persists trimmed cohort");
  assert(!saved?.role, "Profile settings must not overwrite account permissions");
  assert(saved?.enrolment?.firstNames === "Noa Louise" && saved.enrolment.surname === "Brooks", "Save keeps enrolment name in sync");
  assert(saved?.enrolment?.idNumber === "keep-existing-data", "Save preserves other enrolment data");
  assert(document.querySelector('[role="status"]')?.textContent === "Profile changes saved.", "Save confirmation is visible");
  assert(document.documentElement.scrollWidth <= window.innerWidth, "Card fits viewport");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: private draft, cancel, save, name consistency, existing data preservation and responsive width.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
