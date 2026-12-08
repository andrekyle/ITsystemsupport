import { PDFDocument } from "pdf-lib";
import * as pdfjs from "pdfjs-dist";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useDeliveryWorkflow, usePoeReviews, loadPoeDocs, loadProgress, poeDocUnits } from "../src/store";
import { PoePage } from "../src/pages/Poe";
import { UnitPage } from "../src/pages/Course";
import { TrackerReportPage } from "../src/pages/TrackerReport";
import { WORKBOOK_114059 } from "../src/data/workbook114059";
import { activeCourse, saveCourse } from "../src/data/courses";
import type { Profile, PoeDoc } from "../src/types";

const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const person = (role: Profile["role"]): Profile => ({id: role.toLowerCase(), role, name: role, cohortId: "A", createdAt: "2026-12-09", registrationNumber: `TEST-${role}`});
const learner = person("Learner"), facilitator = person("Facilitator"), assessor = person("Assessor"), moderator = person("Moderator");
const unit = "114059", item = `unit-logbook-${unit}`;
let reviews: ReturnType<typeof usePoeReviews>;
let workflow: ReturnType<typeof useDeliveryWorkflow>;
function Harness({actor, us, tracker = false}: {actor: Profile; us: string; tracker?: boolean}) {
  reviews = usePoeReviews(); workflow = useDeliveryWorkflow();
  if (tracker) return <TrackerReportPage profile={actor} />;
  if (actor.role === "Learner") return <UnitPage unitId={us} profile={actor} progress={{units: {}}}
    toggleActivity={() => {}} saveQuizResult={() => {}} setLogbookField={() => {}}
    setLogbookFields={() => {}} saveExerciseResult={() => {}} navigate={() => {}} />;
  return <PoePage profile={actor} logbookUnit={us} />;
}
const root = createRoot(document.getElementById("fixture")!);
async function render(actor: Profile, us = unit, tracker = false) {
  localStorage.setItem("itss.unittab", "logbook"); localStorage.setItem("itss.unittab.us", us);
  flushSync(() => root.render(<Harness key={`${actor.id}:${us}:${tracker}`} actor={actor} us={us} tracker={tracker} />)); await tick(); await tick();
  if (!tracker) await until(() => document.body.textContent?.includes("Completed logbook PDF"), "Logbook route loaded");
}
async function until(check: () => unknown, message: string) {
  for (let n = 0; n < 100; n++) { if (check()) return; await tick(); }
  throw new Error(message + ": " + document.body.textContent?.slice(-900));
}
async function click(label: string, aria = false) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(el => aria ? el.getAttribute("aria-label") === label : el.textContent?.trim() === label);
  assert(button && !button.disabled, `Enabled control: ${label}`); button.click(); await tick();
}
async function upload(file: File) {
  await click("Upload completed logbook PDF");
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Upload completed logbook PDF"]')!;
  assert(input.accept.includes(".pdf"), "PDF upload picker");
  const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files;
  input.dispatchEvent(new Event("change", {bubbles: true})); await tick(); await tick();
}
const current = () => reviews.reviews[learner.id]?.[item];
async function mark(role: "Assessor" | "Moderator") {
  await click(`Place ${role} (${role === "Assessor" ? "Red" : "Green"}) checkmarks`, true);
  const layer = document.querySelector(".poe-pdf-draw-layer")!;
  const bounds = layer.getBoundingClientRect();
  layer.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: bounds.left + bounds.width * .4, clientY: bounds.top + bounds.height * .25})); await tick();
  assert(document.querySelector(".poe-pdf-mark"), "Mark placed on PDF");
  await click(`Add ${role.toLowerCase()} stamp`, true);
  await until(() => role === "Assessor" ? current()?.assessmentStamp : current()?.moderationStamp, `${role} stamp saved`);
}
async function text(doc: PoeDoc) {
  const bytes = await fetch(doc.data!).then(response => response.arrayBuffer());
  const pdf = await pdfjs.getDocument({data: bytes}).promise;
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  const output = content.items.map(item => "str" in item ? item.str : "").join(" ");
  await pdf.cleanup(); return output;
}
async function test() {
  localStorage.clear();
  const canvas = document.createElement("canvas"); canvas.width = 120; canvas.height = 40;
  const context = canvas.getContext("2d")!; context.fillText("Signature", 5, 20);
  assessor.signatureImage = canvas.toDataURL(); moderator.signatureImage = canvas.toDataURL();
  localStorage.setItem("itss.profiles", JSON.stringify([learner, facilitator, assessor, moderator]));
  const outcome = WORKBOOK_114059.outcomes[0], question = outcome.questions[0];
  const answerKey = `learner-workbook.${outcome.id}.${question.id}.answer`;
  localStorage.setItem("itss.progress.learner", JSON.stringify({units: {[unit]: {activities: {}, logbook: {[answerKey]: "Learner's saved assessment guide answer"}}}}));
  saveCourse({...activeCourse(), learnerIds: [learner.id]});
  localStorage.setItem("itss.staff-assignments.shared", JSON.stringify(Object.fromEntries([facilitator, assessor, moderator].map(p => [p.id, {
    courseIds: [activeCourse().id], learnerIds: [learner.id], courseAssignments: {[activeCourse().id]: {learnerIds: [learner.id], cohortRoles: {A: [p.role]}}},
  }]))));
  await render(learner);
  await upload(new File(["not pdf"], "logbook.txt", {type: "text/plain"}));
  assert(!loadPoeDocs(learner.id)[item], "Non-PDF upload rejected");
  await upload(new File(["invalid"], "logbook.pdf", {type: "application/pdf"}));
  assert(!loadPoeDocs(learner.id)[item], "Unreadable PDF rejected");
  const pdf = await PDFDocument.create(); pdf.addPage([600, 800]).drawText("Completed learner logbook", {x: 40, y: 750});
  await upload(new File([new Uint8Array(await pdf.save())], "logbook.pdf", {type: "application/pdf"}));
  await until(() => document.querySelector(".poe-pdf-page-shell"), "Uploaded PDF displayed");
  const original = loadPoeDocs(learner.id)[item]; assert(original, "Upload stored as learner evidence");
  assert(poeDocUnits(item).join() === unit, "Evidence belongs to this unit only");
  assert(!document.querySelector('[aria-label="Add assessor stamp"]'), "Learner cannot stamp");
  await render(learner, "114051");
  assert(document.body.textContent?.includes("Upload completed logbook PDF"), "Other unit has no logbook upload");
  await render(learner); await click("View logbook.pdf", true);
  await until(() => document.querySelector(".poe-pdf-page-shell"), "Saved PDF reopens");
  await reviews.saveEvidenceVersion(facilitator, learner.id, item, original);
  await workflow.transition(facilitator, learner.id, "awaiting-assessment", undefined, [], "Ready", "Ready");
  await render(learner);
  assert(![...document.querySelectorAll("button")].some(el => el.textContent?.trim() === "Upload completed logbook PDF"), "Evidence upload locked during review");
  await render(assessor, unit, true);
  await click("Open Assessment Guide and Logbook for Learner", true);
  await until(() => document.querySelector(".learner-unit-evidence"), "Assessor opens assigned learner evidence from tracker");
  await click("Learner evidence unit standard", true);
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(el => el.textContent?.includes(unit));
  assert(option, "Unit standard option available"); option.click(); await tick();
  await click("View Assessment Guide");
  await until(() => [...document.querySelectorAll<HTMLTextAreaElement>(".learner-assessment-readonly textarea")].some(el => el.value === "Learner's saved assessment guide answer"), "Assessor sees learner's saved guide answers");
  assert([...document.querySelectorAll<HTMLInputElement>(".learner-assessment-readonly input")].every(el => el.matches(":disabled")), "Guide review cannot overwrite learner answers");
  await click("View Logbook");
  await until(() => document.querySelector(".poe-pdf-draw-layer"), "Assessor PDF displayed");
  await mark("Assessor");
  assert((await text(current()!.assessmentStamp!)).includes("ASSESSED AND VERIFIED"), "Assessor stamp embedded in downloadable PDF");
  await click("Close PDF preview", true);
  await click("Competent");
  await click("Send to moderator");
  await until(() => workflow.records[learner.id]?.status === "awaiting-moderation", "Assessor submits learner evidence to moderator");
  await render(moderator); await click("View logbook.pdf", true);
  await until(() => document.querySelector(".poe-pdf-draw-layer"), "Moderator PDF displayed");
  await mark("Moderator");
  const signedText = await text(current()!.moderationStamp!);
  assert(signedText.includes("ASSESSED AND VERIFIED") && signedText.includes("INTERNALLY MODERATED"), "Both role stamps preserved in PDF");
  await click("Close PDF preview", true);
  await click("View Assessment Guide");
  await until(() => [...document.querySelectorAll<HTMLTextAreaElement>(".learner-assessment-readonly textarea")].some(el => el.value === "Learner's saved assessment guide answer"), "Moderator sees submitted learner guide");
  assert(loadProgress(learner.id).units[unit].logbook?.[answerKey] === "Learner's saved assessment guide answer", "Review and moderation preserve learner answers");
  await render(learner); await click("View logbook.pdf", true);
  await until(() => document.querySelector(".poe-pdf-page-shell"), "Learner can view signed PDF");
  assert(!document.querySelector('[aria-label="Add moderator stamp"]'), "Signed learner copy is read-only");
  const unassigned = {...assessor, id: "unassigned-assessor", name: "Unassigned assessor"};
  flushSync(() => root.render(<PoePage profile={unassigned} initialLearnerId={learner.id} />)); await tick(); await tick();
  assert(!document.querySelector(".learner-unit-evidence"), "Unassigned assessor cannot inspect learner guides");
  document.body.dataset.result = "passed";
  document.getElementById("result")!.textContent = "PASS: Learner PDF upload, assessor opens learner guide/logbook from tracker, saved answers preserved, assessor submits to moderator, signatures and stamps, read-only learner access.";
}
test().catch(error => { document.body.dataset.result = "failed"; document.getElementById("result")!.textContent = error.stack ?? String(error); });
