import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useDeliveryWorkflow, usePoeReviews } from "../src/store";
import { TrackerReportPage } from "../src/pages/TrackerReport";
import { PoePage } from "../src/pages/Poe";
import { activeCourse, saveCourse } from "../src/data/courses";
import { POE_SECTIONS } from "../src/data/course";
import type { Profile, PoeDoc } from "../src/types";
import { documentVersions } from "../src/lib/poeVersions";

const tick = () => new Promise(resolve => setTimeout(resolve, 80));
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const makePerson = (role: Profile["role"]): Profile => ({ id: role.toLowerCase(), role, name: role, cohortId: "A", createdAt: "2026-12-06" });
const facilitator = makePerson("Facilitator"), assessor = makePerson("Assessor"), moderator = makePerson("Moderator"), learner = makePerson("Learner");
const item = POE_SECTIONS[0].items[0].id;
let sequence = 0;
const doc = (name: string): PoeDoc => ({ name, type: "text/plain", size: 4, data: "data:text/plain;base64,dGVzdA==", uploadedAt: new Date(Date.UTC(2026, 11, 6, 10, 0, sequence++)).toISOString() });
let reviews: ReturnType<typeof usePoeReviews>;
let workflow: ReturnType<typeof useDeliveryWorkflow>;
function Harness({ actor, page = false }: { actor: Profile; page?: boolean }) {
  reviews = usePoeReviews(); workflow = useDeliveryWorkflow();
  return page ? <PoePage profile={actor} /> : <TrackerReportPage profile={actor} learnerId={learner.id} compact />;
}
const root = createRoot(document.getElementById("fixture")!);
async function render(actor: Profile, page = false) { flushSync(() => root.render(<Harness key={`${actor.id}-${page}`} actor={actor} page={page} />)); await tick(); }
function button(label: string) { const found = [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === label); if (!found) throw new Error(`Missing button: ${label}`); return found; }
async function click(label: string) { const target = button(label); assert(!target.disabled, `${label} must be enabled`); target.click(); await tick(); }
async function returnWork(label: string) {
  await click(label);
  const area = document.querySelector<HTMLTextAreaElement>(".workflow-note textarea")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Please correct the highlighted evidence.");
  area.dispatchEvent(new Event("input", { bubbles: true })); await tick();
  await click("Return for correction");
}
const current = () => reviews.reviews[learner.id]?.[item];
async function assess(name: string) {
  await reviews.setStamp(assessor, learner.id, item, "Assessor", doc(name), current()?.evidence ?? original);
  reviews.setReview(assessor, learner.id, item, "competent"); await tick();
}
let original = doc("original.txt");
async function test() {
  localStorage.clear();
  localStorage.setItem("itss.profiles", JSON.stringify([facilitator, assessor, moderator, makePerson("Super User"), learner]));
  saveCourse({ ...activeCourse(), learnerIds: [learner.id] });
  localStorage.setItem("itss.staff-assignments.shared", JSON.stringify(Object.fromEntries([facilitator, assessor, moderator].map(person => [person.id, { courseIds: [activeCourse().id], learnerIds: [learner.id], courseAssignments: { [activeCourse().id]: { learnerIds: [learner.id], cohortRoles: { A: [person.role] } } } }]))));

  await render(assessor, true);
  assert(!document.querySelector(".poe-table"), "Assigned learners are hidden before submission to the assessor");
  await render(moderator, true);
  assert(!document.querySelector(".poe-table"), "Assigned learners are hidden before submission to the moderator");
  await render(facilitator, true); await click("Upload document");
  const initialTransfer = new DataTransfer();
  initialTransfer.items.add(new File(["Initial evidence"], "original.txt", { type: "text/plain" }));
  const initialUpload = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  initialUpload.files = initialTransfer.files;
  initialUpload.dispatchEvent(new Event("change", { bubbles: true })); await tick(); await tick();
  original = current().evidence!;
  assert(original?.name === "original.txt", "Assigned facilitator can upload initial evidence");
  await click("Send to assessor");
  await render(moderator, true);
  assert(!document.querySelector(".poe-table"), "Assessment submissions are not yet visible to the moderator");
  await render(assessor); await returnWork("Return to facilitator");
  assert(current().correction?.to === "Facilitator", "Even unmarked evidence gets a required correction round");
  await render(facilitator); assert(button("Resubmit to assessor").disabled, "Unmarked returns cannot be resubmitted unchanged");
  await reviews.saveEvidenceVersion(facilitator, learner.id, item, doc("facilitator-precheck.txt"), original); await tick();
  await click("Resubmit to assessor");
  await render(assessor); assert(button("Send to moderator").disabled, "Unmarked evidence cannot proceed");
  await assess("assessor-v1.txt");
  reviews.setReview(assessor, learner.id, item, "nyc", "Correct the answer"); await tick();
  await returnWork("Return to facilitator");
  assert(workflow.records[learner.id].returnedTo === "Facilitator", "Assessor returns to facilitator");
  assert(!current().assessmentStamp && current().versions!.some(v => v.doc.name === "assessor-v1.txt"), "Return preserves assessor V1 and invalidates its stamp");
  await render(facilitator); assert(button("Resubmit to assessor").disabled, "Cannot resubmit without correction");
  await render(facilitator, true);
  await click("Upload correction");
  const transfer = new DataTransfer();
  transfer.items.add(new File(["Corrected learner evidence"], "facilitator-v2.txt", { type: "text/plain" }));
  const upload = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  upload.files = transfer.files;
  upload.dispatchEvent(new Event("change", { bubbles: true })); await tick(); await tick();
  const correction = current().evidence!;
  assert(correction?.name === "facilitator-v2.txt", "Facilitator uploads a new version through the correction control");
  await click("Resubmit to assessor");
  await render(assessor); await assess("assessor-v2.txt"); await click("Send to moderator");
  await render(moderator);
  await reviews.setStamp(moderator, learner.id, item, "Moderator", doc("moderator-v1.txt"), correction);
  reviews.setModeration(moderator, learner.id, item, "returned", "Check the calculation"); await tick();
  await returnWork("Return to assessor");
  assert(workflow.records[learner.id].returnedTo === "Assessor", "Moderator returns to assessor");
  assert(!current().moderationStamp && !current().assessmentStamp && !current().status, "Old approvals do not count after return");
  assert(current().versions!.some(v => v.doc.name === "moderator-v1.txt" && v.note === "Check the calculation"), "Moderator document and note survive return");
  await render(assessor); assert(button("Send to moderator").disabled, "Correction needs a fresh stamped decision");
  await render(assessor, true);
  assert(document.querySelector(".poe-correction-summary")?.textContent?.includes(POE_SECTIONS[0].items[0].label), "Returned submission is identified above the section tabs");
  assert(document.querySelector(".poe-item-cell")?.textContent?.includes("Check the calculation"), "The specific moderator feedback is visible on the submission");
  assert(!document.querySelector(".poe-item-cell")?.textContent?.includes("Not yet competent"), "Cleared decisions are not falsely shown as not competent");
  await click("View feedback");
  assert(document.querySelector(".poe-version-switcher")?.textContent?.includes("read-only"), "Feedback opens the preserved version");
  await click("Edit current");
  assert(!document.querySelector(".poe-version-switcher")?.textContent?.includes("read-only"), "Assessor can return directly to the editable version");
  assert(document.querySelector(".poe-review-actions"), "Assessor decision controls remain available during corrections");
  await render(assessor);
  await assess("assessor-v3.txt"); await click("Send to moderator");
  await render(moderator);
  assert(button("Complete moderation").disabled, "Old moderator stamp cannot complete a new round");
  await reviews.setStamp(moderator, learner.id, item, "Moderator", doc("moderator-v2.txt"), correction);
  reviews.setModeration(moderator, learner.id, item, "confirmed"); await tick();
  await click("Complete moderation");
  assert(workflow.records[learner.id].status === "moderated", "Full correction route completes");
  const versions = documentVersions(current(), correction, item, item);
  for (const name of ["original.txt", "assessor-v1.txt", "facilitator-v2.txt", "assessor-v2.txt", "moderator-v1.txt", "assessor-v3.txt", "moderator-v2.txt"]) assert(versions.some(v => v.doc.name === name), `Missing preserved version ${name}`);

  await render(moderator, true);
  const view = document.querySelector<HTMLButtonElement>('button[aria-label="View facilitator-v2.txt"]');
  assert(view, "Completed evidence remains available to the moderator"); view!.click(); await tick();
  const selector = document.querySelector<HTMLButtonElement>('button[aria-label="Document version"]');
  assert(selector && !document.querySelector('select[aria-label="Document version"]'), "Version switcher uses the app dropdown");
  selector!.click(); await tick();
  const options = [...document.querySelectorAll<HTMLElement>('.poe-version-switcher [role="option"]')];
  assert(options.length >= 8, "Version switcher exposes every round");
  options.find(option => option.textContent?.includes("Moderator V1"))!.click(); await tick();
  assert(document.querySelector(".poe-version-switcher")?.textContent?.includes("read-only"), "Previous versions are read-only");
  assert(!document.querySelector(".poe-mark-colors"), "Historical versions cannot be marked");
  const preservedReview = JSON.stringify(current());
  for (const actor of [facilitator, assessor, moderator, learner]) {
    let rejected = false;
    try { workflow.reopenModeration(actor, learner.id); } catch { rejected = true; }
    assert(rejected, `${actor.role} cannot reopen final moderation`);
  }
  assert(workflow.records[learner.id].status === "moderated", "Rejected reopen leaves final status intact");
  assert(![...document.querySelectorAll("button")].some(b => b.textContent === "Reopen moderation"), "Moderator has no reopen action");
  await render(makePerson("Super User"), true);
  assert(document.querySelector('button[aria-label="Choose whose POE to view"]')?.textContent?.includes("Learner"), "Super user defaults to a learner POE");
  document.querySelector<HTMLButtonElement>('button[aria-label="Choose whose POE to view"]')!.click(); await tick();
  const poeOptions = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  assert(poeOptions.length === 1 && poeOptions[0].textContent?.startsWith("Learner"), "POE selector excludes facilitators, assessors, moderators and super users");
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.trim() === "Learner Learner" || option.textContent?.startsWith("Learner"))!.click(); await tick();
  await click("Reopen moderation");
  assert(workflow.records[learner.id].status === "awaiting-moderation", "Super user reopens final moderation");
  assert(JSON.stringify(current()) === preservedReview, "Reopening retains all results, stamps and versions");
  assert(workflow.records[learner.id].history.at(-1)?.note === "Moderation decision reopened", "Reopening is audited");
  await render(moderator, true);
  assert(document.querySelector(".poe-moderation-bar"), "Assigned moderator can resume moderation");
  assert(!button("Refer for corrective action").disabled, "Reopened decisions are editable");
  localStorage.setItem("itss.profiles", JSON.stringify([facilitator, assessor, moderator, makePerson("Super User")]));
  await render(makePerson("Super User"), true);
  assert(document.getElementById("fixture")?.textContent?.includes("No learner profiles"), "Staff-only directories show an empty state");
  assert(!document.querySelector('.poe-viewer'), "Empty directories do not fall back to a staff POE");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: facilitator → assessor → facilitator corrections → assessor → moderator → assessor corrections → moderator completion; stamps invalidated, all versions preserved, history switcher read-only.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = error.stack ?? String(error); });
