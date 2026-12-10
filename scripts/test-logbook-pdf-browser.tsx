import { PDFDocument, PDFDict, PDFName, PDFRawStream, PDFNumber } from "pdf-lib";
import * as pdfjs from "pdfjs-dist";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useDeliveryWorkflow, usePoeReviews, loadPoeReviews, loadPoeDocs, loadProgress, poeDocUnits } from "../src/store";
import { PoePage } from "../src/pages/Poe";
import { UnitPage } from "../src/pages/Course";
import { TrackerReportPage } from "../src/pages/TrackerReport";
import { WORKBOOK_114050 } from "../src/data/workbook114050";
import { WORKBOOK_8252 } from "../src/data/workbook8252";
import { activeCourse, saveCourse } from "../src/data/courses";
import { getFileBlob } from "../src/lib/files";
import type { Profile, PoeDoc } from "../src/types";

const tick = () => new Promise(resolve => setTimeout(resolve, 80));
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const person = (role: Profile["role"]): Profile => ({id: role.toLowerCase(), role, name: role, cohortId: "A", createdAt: "2026-12-09", registrationNumber: `TEST-${role}`});
const learner = person("Learner"), facilitator = person("Facilitator"), assessor = person("Assessor"), moderator = person("Moderator");
const unit = "114050", item = `unit-logbook-${unit}`;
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
  if (!tracker && us !== "114059") await until(() => document.body.textContent?.includes("Completed logbook PDF"), "Logbook route loaded");
}
async function until(check: () => unknown, message: string) {
  for (let n = 0; n < 375; n++) { if (check()) return; await tick(); }
  throw new Error(message + ": " + document.querySelector(".poe-error")?.textContent + " " + document.body.textContent?.slice(-900));
}
async function click(label: string, aria = false) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(el => !el.closest("[hidden]") && (aria ? el.getAttribute("aria-label") === label : el.textContent?.trim() === label));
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
async function mark(role: "Assessor" | "Moderator", review = current) {
  await click(`Place ${role} (${role === "Assessor" ? "Red" : "Green"}) checkmarks`, true);
  const layer = document.querySelector(".poe-pdf-draw-layer")!;
  const bounds = layer.getBoundingClientRect();
  layer.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: bounds.left + bounds.width * .4, clientY: bounds.top + bounds.height * .25})); await tick();
  assert(document.querySelector(".poe-pdf-mark"), "Mark placed on PDF");
  const tickBounds = document.querySelector<SVGGraphicsElement>(".poe-pdf-mark-visible")!.getBBox();
  assert(tickBounds.width > 0 && tickBounds.height > 0, "Original assessment tick is visible");
  await click(`Add ${role.toLowerCase()} stamp`, true);
  await until(() => role === "Assessor" ? review()?.assessmentStamp : review()?.moderationStamp, `${role} stamp saved`);
}
async function text(doc: PoeDoc) {
  const bytes = await (await getFileBlob(doc))!.arrayBuffer();
  const pdf = await pdfjs.getDocument({data: bytes}).promise;
  const pages = [];
  for (let index = 1; index <= pdf.numPages; index++) {
    const page = await pdf.getPage(index);
    const content = await page.getTextContent();
    pages.push(content.items.map(item => "str" in item ? item.str : "").join(" "));
  }
  const output = pages.join(" ");
  await pdf.cleanup(); return output;
}
async function test() {
  localStorage.clear();
  const canvas = document.createElement("canvas"); canvas.width = 120; canvas.height = 40;
  const context = canvas.getContext("2d")!; context.fillText("Signature", 5, 20);
  assessor.signatureImage = canvas.toDataURL(); moderator.signatureImage = canvas.toDataURL();
  localStorage.setItem("itss.profiles", JSON.stringify([learner, facilitator, assessor, moderator]));
  const outcome = WORKBOOK_114050.outcomes[0], question = outcome.questions[0];
  const answerKey = `learner-workbook.${outcome.id}.${question.id}.answer`;
  const reportOutcome = WORKBOOK_8252.outcomes[0], reportQuestion = reportOutcome.questions[0];
  localStorage.setItem("itss.progress.learner", JSON.stringify({units: {
    [unit]: {activities: {}, logbook: {[answerKey]: "Learner's saved assessment instrument answer"}},
    "8252": {activities: {}, logbook: {[`learner-workbook.${reportOutcome.id}.${reportQuestion.id}.answer`]: "Completed business report from learner"}},
  }}));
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
  await render(learner, "114059");
  assert(![...document.querySelectorAll('[role="tab"]')].some(el => el.textContent?.trim() === "Logbook"), "Unit without a logbook has no Logbook tab");
  assert(!document.body.textContent?.includes("Upload completed logbook PDF"), "Unit without a logbook does not request an upload");
  await render(learner); await click("View logbook.pdf", true);
  await until(() => document.querySelector(".poe-pdf-page-shell"), "Saved PDF reopens");
  await reviews.saveEvidenceVersion(facilitator, learner.id, item, original);
  await workflow.transition(facilitator, learner.id, "awaiting-assessment", undefined, [], "Ready", "Ready");
  await render(learner);
  assert(![...document.querySelectorAll("button")].some(el => el.textContent?.trim() === "Upload completed logbook PDF"), "Evidence upload locked during review");
  await reviews.saveEvidenceVersion(facilitator, learner.id, `unit-workbook-${unit}`, {...original, name: `US-${unit}-completed-workbook.pdf`});
  await render(assessor, unit, true);
  await click("Open Assessment Instrument and Logbook for Learner", true);
  await until(() => document.querySelector('.poe-section-tabs [data-tooltip="Assessment Instrument"]'), "Assessor opens assessment instrument list");
  const sectionTabs = document.querySelector(".poe-section-tabs")!;
  assert(!document.querySelector('[aria-label="Learner evidence unit standard"]'), "Workbook unit dropdown removed");
  assert(document.querySelector('[aria-label="View workbook US 8252"]'), "Other workbook units appear in the list with an eye");
  const workbookEye = document.querySelector<HTMLButtonElement>(`[aria-label="View workbook US ${unit}"]`)!;
  const workplaceEye = document.querySelector<HTMLButtonElement>('.poe-doc-line .poe-view:not([aria-label^="View workbook"])')!;
  assert(workbookEye.parentElement?.classList.contains("poe-file-actions"), "Workbook eye uses the Workplace eye wrapper");
  assert(getComputedStyle(workbookEye).backgroundColor === getComputedStyle(workplaceEye).backgroundColor && getComputedStyle(workbookEye).width === getComputedStyle(workplaceEye).width, "Workbook eye matches existing eye styling");
  const logbooksTab = sectionTabs.querySelector<HTMLButtonElement>('[data-tooltip="Unit logbooks"]')!;
  await click(`View workbook US ${unit}`, true);
  await until(() => document.querySelector(".learner-assessment-readonly .lw-cover"), "Original workbook renders before capture");
  const originalCover = document.querySelector<HTMLElement>(".learner-assessment-readonly .lw-cover")!;
  const originalCoverRatio = originalCover.offsetHeight / originalCover.offsetWidth;
  assert(originalCover.offsetWidth > 850, "Workbook keeps full paper width instead of reflowing in the narrow panel");
  await until(() => document.querySelector(".poe-pdf-draw-layer"), "Workbook eye opens the marking PDF on the right");
  assert(document.querySelector(".poe-preview-panel"), "Workbook uses the right-hand preview panel");
  assert(document.querySelector(".workbook-review-backdrop")?.getBoundingClientRect().width === innerWidth, "Backdrop fully hides the page behind workbook review");
  const workbookTable = document.querySelector<HTMLTableElement>(".workbook-table")!;
  assert(getComputedStyle(workbookTable.querySelector("th")!).display === "none", "Item column is hidden while the workbook preview is open");
  assert(Math.abs(document.querySelector(".workbook-preview")!.getBoundingClientRect().width / innerWidth - .7) < .01, "Workbook preview uses seventy percent of the screen width");
  assert(getComputedStyle(workbookTable.querySelector(".poe-workbook-unit")!).display !== "none", "Compact evidence rail retains the unit number");
  const learnerSelector = document.querySelector(".poe-viewer .nice-select")!;
  assert(getComputedStyle(learnerSelector).minWidth === "0px", "Learner selector can fit the narrow rail");
  assert(getComputedStyle(document.querySelector(".poe-workflow-card .delivery-actions")!).display === "grid", "Workflow buttons stack in the narrow rail");
  assert(parseFloat(getComputedStyle(document.querySelector(".poe-page-heading .page-title")!).fontSize) < 26, "POE heading fits the narrow rail");
  const workbookReview = () => loadPoeReviews()[learner.id]?.[`unit-workbook-${unit}`];
  assert(workbookReview()?.evidence, "Workbook assessment copy persists separately from learner answers");
  assert(workbookReview()!.evidence!.name.endsWith("original-layout-v3.pdf"), "Current workbook uses the sharp original-layout capture");
  const sharpPdf = await PDFDocument.load(await (await getFileBlob(workbookReview()!.evidence!))!.arrayBuffer());
  const imageResources = sharpPdf.getPages()[0].node.Resources()!.lookup(PDFName.of("XObject"), PDFDict);
  const imageWidths = imageResources.entries().map(([, reference]) => {
    const resource = sharpPdf.context.lookup(reference);
    return resource instanceof PDFRawStream && resource.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")
      ? resource.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber() : 0;
  });
  assert(Math.max(...imageWidths) >= 2800, "Workbook page is captured at threefold resolution");
  assert(workbookReview()!.versions?.some(version => version.doc.name === `US-${unit}-completed-workbook.pdf`), "Retired copies stay archived without changing learner work");
  const layoutPdf = await pdfjs.getDocument({data: await (await getFileBlob(workbookReview()!.evidence!))!.arrayBuffer()}).promise;
  const cover = await layoutPdf.getPage(1);
  const coverCanvas = document.createElement("canvas");
  const coverViewport = cover.getViewport({scale: 1}); coverCanvas.width = coverViewport.width; coverCanvas.height = coverViewport.height;
  const coverContext = coverCanvas.getContext("2d")!;
  await cover.render({canvas: coverCanvas, canvasContext: coverContext, viewport: coverViewport}).promise;
  await fetch("/workbook-cover.png", {method: "POST", body: await new Promise<Blob>(resolve => coverCanvas.toBlob(blob => resolve(blob!)))});
  assert(Math.abs(coverViewport.height / coverViewport.width - originalCoverRatio) < .02, `Assessment copy keeps the same page proportions as the on-screen workbook (source ${originalCoverRatio}, copy ${coverViewport.height / coverViewport.width})`);
  const pixel = coverContext.getImageData(Math.floor(coverCanvas.width * .94), Math.floor(coverCanvas.height * .5), 1, 1).data;
  assert(pixel[0] > 180 && pixel[1] > 40 && pixel[1] < 190 && pixel[2] < 100, `Assessment PDF preserves the workbook's orange cover panel (${[...pixel]})`);
  const logoPixels = coverContext.getImageData(50, 15, 350, 100).data;
  let greenLogoPixels = 0;
  for (let index = 0; index < logoPixels.length; index += 4) {
    if (logoPixels[index] < 100 && logoPixels[index + 1] > 80 && logoPixels[index + 1] < 190 && logoPixels[index + 2] < 170) greenLogoPixels++;
  }
  assert(greenLogoPixels > 30, "Original workbook logo remains visible in the assessment PDF");
  assert(layoutPdf.numPages > 3, "Original workbook page structure is preserved");
  await layoutPdf.cleanup();
  assert((await text(workbookReview()!.evidence!)).includes("Learner's saved assessment instrument answer"), "Assessment PDF includes the learner's saved response");
  await mark("Assessor", workbookReview);
  assert((await text(workbookReview()!.assessmentStamp!)).includes("ASSESSED AND VERIFIED"), "Workbook assessor stamp is saved");
  assert(![...document.querySelectorAll("button")].some(button => button.textContent?.includes("Create updated assessment copy")), "Workbook review has no rebuild control");
  await click("Close PDF preview", true);
  const savedWorkbookPath = workbookReview()!.evidence!.path;
  await click(`View workbook US ${unit}`, true);
  await until(() => document.querySelector(".poe-pdf-draw-layer"), "Saved workbook reopens");
  assert(workbookReview()!.evidence!.path === savedWorkbookPath, "Reopening reuses the saved workbook file");
  assert(!document.body.textContent?.includes("Preparing completed workbook..."), "Saved workbook opens without preparing another copy");
  await click("Close PDF preview", true);
  const workbookRow = document.querySelector(`[aria-label="View workbook US ${unit}"]`)!.closest("tr")!;
  const competent = [...workbookRow.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "Competent");
  assert(competent && !competent.disabled, "Workbook decision available after stamping"); competent.click(); await tick();
  logbooksTab.click(); await tick();
  await click("View logbook.pdf", true);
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
  flushSync(() => root.render(<PoePage profile={moderator} initialLearnerId={learner.id} />)); await tick();
  await click(`View workbook US ${unit}`, true);
  await until(() => document.querySelector(".poe-pdf-draw-layer"), "Moderator opens assessed workbook PDF");
  await mark("Moderator", workbookReview);
  const workbookText = await text(workbookReview()!.moderationStamp!);
  assert(workbookText.includes("ASSESSED AND VERIFIED") && workbookText.includes("INTERNALLY MODERATED"), "Workbook retains both assessor and moderator stamps");
  await click("Close PDF preview", true);
  assert(loadProgress(learner.id).units[unit].logbook?.[answerKey] === "Learner's saved assessment instrument answer", "Review and moderation preserve learner answers");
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
