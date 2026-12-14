import { createRoot } from "react-dom/client";
import { OnboardingPage } from "../src/pages/Onboarding";
import { loadOnboardingPacks, persistOnboardingPacks } from "../src/lib/onboardingStorage";
import type { OnboardingPack } from "../src/store";
import type { Profile } from "../src/types";
import "../src/styles.css";

const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const tick = () => new Promise(resolve => setTimeout(resolve, 30));
async function until(check: () => unknown | Promise<unknown>) {
  const origin = new Error("Timed out waiting for UI or persistence");
  for (let i = 0; i < 150; i++) { if (await check()) return; await tick(); }
  throw origin;
}
function clickLabel(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(item => item.getAttribute("aria-label") === label);
  assert(button, `Missing action: ${label}`); button!.click();
}
function clickText(text: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(item => item.textContent?.trim() === text);
  assert(button, `Missing button: ${text}`); button!.click();
}
function input(selector: string, value: string) {
  const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  assert(element, `Missing input: ${selector}`);
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}
const profile: Profile = { id: "staff", name: "Staff", role: "Admin", createdAt: "2026-10-01T10:00:00Z" };
const pack: OnboardingPack = {
  id: "management-test", name: "Management test", audience: "learners", by: "Staff", byId: "staff", createdAt: profile.createdAt,
  files: ["Module/Notes.txt", "Module/Nested/More.txt", "Module extra/Keep.txt"].map((relativePath, index) => ({
    id: String(index), name: relativePath.split("/").pop()!, relativePath,
    type: "text/plain", size: 5, data: "data:text/plain;base64,SGVsbG8=", by: "Staff", byId: "staff", uploadedAt: profile.createdAt,
  })),
};
let root = createRoot(document.getElementById("fixture")!);
const stored = async () => (await loadOnboardingPacks())[0];
async function test() {
  for (const method of ["alert", "prompt", "confirm", "open"] as const) {
    (window as unknown as Record<string, unknown>)[method] = () => { throw new Error(`Browser popup used: ${method}`); };
  }
  await persistOnboardingPacks([pack]);
  root.render(<OnboardingPage profile={profile} route={{ page: "onboarding", packId: pack.id }} navigate={() => {}} />);
  await until(() => document.querySelector('[aria-label="Rename folder Module"]'));
  clickLabel("Rename folder Module"); await tick();
  input("#ob-entry-name", "Renamed"); await tick(); clickText("Save changes");
  await until(async () => (await stored()).files[1].relativePath === "Renamed/Nested/More.txt");
  await until(() => !document.querySelector('[role="dialog"]'));
  assert((await stored()).files[2].relativePath === "Module extra/Keep.txt", "Folder rename changed a prefix sibling");
  const folderButton = [...document.querySelectorAll<HTMLButtonElement>(".ob-folder-row .ob-entry-name")].find(item => item.textContent === "Renamed");
  folderButton!.click(); await tick();
  clickLabel("Rename Notes.txt"); await tick(); input("#ob-entry-name", "Guide.txt"); await tick(); clickText("Save changes");
  await until(async () => (await stored()).files[0].relativePath === "Renamed/Guide.txt");
  await until(() => !document.querySelector('[role="dialog"]'));
  clickLabel("Edit Guide.txt");
  await until(() => document.querySelector("#ob-entry-content"));
  assert((document.querySelector("#ob-entry-content") as HTMLTextAreaElement).value === "Hello", "Editor did not load contents");
  input("#ob-entry-content", "Updated contents"); await tick(); clickText("Save changes");
  await until(async () => (await stored()).files[0].size === 16);
  await until(() => !document.querySelector('[role="dialog"]'));
  const updated = (await stored()).files[0];
  assert(await (await fetch(updated.data!)).text() === "Updated contents", "Edited content was not persisted");
  clickLabel("Remove Guide.txt"); await tick(); clickText("Cancel"); await tick();
  assert((await stored()).files.length === 3, "Cancel deleted a file");
  clickLabel("Remove Guide.txt"); await tick(); clickText("Delete file");
  await until(async () => (await stored()).files.length === 2);
  await until(() => !document.querySelector('[role="dialog"]'));
  clickText("Management test"); await tick();
  clickLabel("Delete folder Renamed"); await tick();
  assert(document.querySelector('[role="dialog"]')?.textContent?.includes("all 1 files"), "Folder delete did not show descendant count");
  clickText("Delete folder");
  await until(async () => (await stored()).files.length === 1);
  await until(() => !document.querySelector('[role="dialog"]'));
  assert((await stored()).files[0].relativePath === "Module extra/Keep.txt", "Folder delete removed a prefix sibling");
  root.unmount(); root = createRoot(document.getElementById("fixture")!);
  root.render(<OnboardingPage profile={{ ...profile, role: "Learner" }} route={{ page: "onboarding", packId: pack.id }} navigate={() => {}} />);
  await until(() => document.querySelector(".ob-folder-row"));
  assert(!document.querySelector('[aria-label^="Rename folder"]'), "Learner can rename folders");
  assert(!document.querySelector('[aria-label^="Delete folder"]'), "Learner can delete folders");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: folder and file renames, nested paths, text editor persistence, delete cancellation, confirmed file/folder deletion, sibling preservation, learner permissions and no browser popups";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error.stack ?? error) + "\n" + document.querySelector("#fixture")?.textContent; });
