import { createRoot } from "react-dom/client";
import { UnitPage } from "../src/pages/Course";
import "../src/styles.css";

const tick = () => new Promise(resolve => setTimeout(resolve, 70));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const root = createRoot(document.getElementById("fixture")!);
async function render(unitId = "114059", role = "Super User") {
  root.render(<UnitPage unitId={unitId} profile={{id: role, name: "Test", role} as any}
    progress={{units: {}}} toggleActivity={() => {}} saveQuizResult={() => {}}
    setLogbookField={() => {}} setLogbookFields={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />);
  await tick(); await tick();
}
let stage = "initial";
function tab(label: string) {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(el => el.textContent?.trim() === label);
  assert(button, `${stage}: Tab exists: ${label}; tabs: ${Array.from(document.querySelectorAll('[role="tab"]')).map(el => el.textContent).join(", ")}`); return button;
}
async function click(label: string) {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(el => el.textContent?.trim() === label);
  assert(button && !button.disabled, `Enabled button: ${label}`);
  button.click(); await tick(); await tick();
}
async function edit(label: string, value: string, key = "Enter") {
  tab(label).dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await tick();
  const input = document.querySelector<HTMLInputElement>(".unit-tab-name-input");
  assert(input, "Inline editor opens");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", {bubbles: true})); await tick();
  input.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true})); await tick();
}
async function test() {
  await render();
  assert(!Array.from(document.querySelectorAll('[role="tab"]')).some(el => el.textContent?.trim() === "Activity"), "Activity tab is hidden");
  stage = "Enter save";
  await edit("Notes", "Classwork"); assert(tab("Classwork"), "Enter saves rename");
  tab("Classwork").click(); await tick(); assert(tab("Classwork").getAttribute("aria-selected") === "true", "Renamed tab still navigates");
  await edit("Classwork", "Cancelled", "Escape"); assert(tab("Classwork"), "Escape cancels");
  await edit("Classwork", "   "); assert(tab("Classwork"), "Blank label rejected");
  stage = "remount";
  root.render(<div />); await tick(); await render();
  assert(tab("Classwork"), "Saved label survives remount from storage");
  await render("114051"); assert(tab("Notes"), "Another unit keeps its default label");
  await render("114059", "Learner"); assert(tab("Classwork"), "Learner sees shared renamed label");
  tab("Classwork").dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await tick();
  assert(!document.querySelector(".unit-tab-name-input"), "Learner cannot rename tabs");
  await render("114059", "Admin");
  await edit("Classwork", "Admin classwork");
  assert(tab("Admin classwork"), "Admin can rename tabs");
  await edit("Admin classwork", "Classwork");
  assert(!document.querySelector(".unit-tab-manager-panel"), "App dropdown starts closed");
  await click("Manage tabs");
  assert(document.querySelector('.unit-tab-manager-toggle[aria-expanded="true"]'), "App dropdown opens accessibly");
  await click("Add tab");
  const name = document.querySelector<HTMLInputElement>('[aria-label="New tab name"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Resources");
  name.dispatchEvent(new Event("input", {bubbles: true})); await tick();
  await click("Create tab");
  assert(tab("Resources").getAttribute("aria-selected") === "true", "New tab opens");
  const body = document.querySelector<HTMLElement>(".unit-custom-tab-content")!;
  body.innerText = "Shared resources for this unit";
  body.dispatchEvent(new FocusEvent("focusout", {bubbles: true})); await tick();
  await click("Remove current tab");
  assert(!Array.from(document.querySelectorAll('[role="tab"]')).some(el => el.textContent === "Resources"), "Removed tab disappears");
  assert(document.querySelector('[role="tab"][aria-selected="true"]'), "Removal selects a remaining tab");
  await click("Restore Resources"); await click("Resources");
  assert(document.querySelector(".unit-custom-tab-content")?.textContent === "Shared resources for this unit", "Restore preserves tab content");
  root.render(<div />); await tick(); await render("114059", "Learner");
  await click("Resources");
  assert(document.querySelector(".unit-custom-tab-content")?.textContent === "Shared resources for this unit", "Learners see saved custom content");
  assert(!document.querySelector(".unit-tab-manager"), "Learners cannot manage tabs");
  assert(!document.querySelector('.unit-custom-tab-content[contenteditable]'), "Learners cannot edit custom content");
  await render("114051", "Admin");
  assert(!Array.from(document.querySelectorAll('[role="tab"]')).some(el => el.textContent === "Resources"), "New tabs are specific to the unit");
  for (const role of ["Facilitator", "Assessor", "Moderator"]) {
    await render("114059", role);
    const button = tab("Classwork");
    button.dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await tick();
    button.dispatchEvent(new KeyboardEvent("keydown", {key: "F2", bubbles: true})); await tick();
    assert(!document.querySelector(".unit-tab-name-input"), `${role} cannot rename tabs`);
    assert(!document.querySelector(".unit-tab-rename-hint"), `${role} has no rename hint`);
    assert(!document.querySelector(".unit-tab-manager"), `${role} cannot manage tabs`);
  }
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: Admin and Super User rename; add, remove, restore, content persistence and unit isolation; other roles cannot edit or manage tabs";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = String(error); });
