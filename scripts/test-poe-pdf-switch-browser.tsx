import { PDFDocument } from "pdf-lib";
import * as pdfjs from "pdfjs-dist";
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

async function until(check: () => unknown, label: string) {
  for (let n = 0; n < 100; n++) { if (check()) return; await tick(); }
  throw new Error("Timed out: " + label + " " + document.body.textContent?.slice(-1000));
}
async function aria(label: string) {
  const b = document.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]');
  assert(b && !b.disabled, "Enabled control: " + label); b!.click(); await tick();
}
async function open(actor: Profile) {
  await render(actor, true);
  const eye = document.querySelector<HTMLButtonElement>('button[aria-label="View script.pdf"]')!;
  assert(eye, "Script is visible"); eye.click();
  await until(() => document.querySelector(".poe-pdf-draw-layer"), "PDF rendered");
  document.querySelector(".poe-pdf-draw-layer")!.scrollIntoView();
}
async function place(x: number, y: number) {
  await until(()=>document.querySelector(".poe-pdf-draw-layer"),"annotation layer ready");
  const layer = document.querySelector(".poe-pdf-draw-layer")!;
  const r = layer.getBoundingClientRect();
  layer.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width*x, clientY:r.top+r.height*y }));
  await tick();
}
async function save(label: string, role: "Assessor" | "Moderator") {
  const before = role === "Assessor" ? current().assessmentStamp : current().moderationStamp;
  await aria(label);
  await until(() => (role === "Assessor" ? current().assessmentStamp : current().moderationStamp) !== before, "saved PDF");
}
async function pixels(doc: PoeDoc, channel: "red" | "green") {
  const bytes = await fetch(doc.data!).then(r => r.arrayBuffer());
  const pdf = await pdfjs.getDocument({data: bytes}).promise;
  const page = await pdf.getPage(1), viewport = page.getViewport({scale:1});
  const canvas = document.createElement("canvas"); canvas.width=viewport.width; canvas.height=viewport.height;
  await page.render({canvas,viewport}).promise;
  const image=canvas.getContext("2d")!.getImageData(0,0,canvas.width,500).data;
  let count=0;
  for(let i=0;i<image.length;i+=4) if(channel==="red" ? image[i]>image[i+1]*1.4 && image[i]>image[i+2]*1.4 : image[i+1]>image[i]*1.4 && image[i+1]>image[i+2]*1.4) count++;
  await pdf.cleanup(); return count;
}
async function autoSaved() {
  await until(()=>document.querySelector(".poe-mark-feedback")?.textContent==="Mark changes saved automatically." && !document.querySelector<HTMLButtonElement>('button[aria-label="Remove marks"]')?.disabled,"automatic save completed");
}
async function test() {
  localStorage.clear();
  assessor.registrationNumber="TEST-A"; moderator.registrationNumber="TEST-M";
  localStorage.setItem("itss.profiles",JSON.stringify([facilitator,assessor,moderator,learner]));
  saveCourse({...activeCourse(),learnerIds:[learner.id]});
  localStorage.setItem("itss.staff-assignments.shared",JSON.stringify(Object.fromEntries([facilitator,assessor,moderator].map(p=>[p.id,{courseIds:[activeCourse().id],learnerIds:[learner.id],courseAssignments:{[activeCourse().id]:{learnerIds:[learner.id],cohortRoles:{A:[p.role]}}}}]))));
  const pdf=await PDFDocument.create(); pdf.addPage([600,800]).drawText("Original learner answer",{x:40,y:760,size:12});
  original={name:"script.pdf",type:"application/pdf",size:100,uploadedAt:new Date().toISOString(),data:await pdf.saveAsBase64({dataUri:true})};
  await render(facilitator);
  await reviews.saveEvidenceVersion(facilitator,learner.id,item,original);
  await workflow.transition(facilitator,learner.id,"awaiting-assessment", undefined, [], "Assessment ready", "Ready"); await tick();
  await open(assessor);
  await aria("Place Assessor (Red) checkmarks"); await place(.3,.2);
  await aria("Switch to crosses for wrong answers"); await place(.6,.4);
  assert(document.querySelectorAll(".poe-pdf-mark").length===2,"Check and cross placed");
  await aria("Undo last mark");
  assert(document.querySelectorAll(".poe-pdf-mark").length===1,"Undo removes the latest cross only");
  await aria("Redo last mark");
  assert(document.querySelectorAll(".poe-pdf-mark").length===2,"Redo restores undone cross");
  await aria("Undo last mark"); await place(.6,.4);
  assert(document.querySelector<HTMLButtonElement>('button[aria-label="Redo last mark"]')!.disabled,"New mark clears redo history");
  async function gradeInput(label: string, value: string) {
    const input=document.querySelector<HTMLInputElement>('input[aria-label="'+label+'"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,value);
    input.dispatchEvent(new Event("input",{bubbles:true})); await tick();
  }
  await gradeInput("Marks earned","21"); await gradeInput("Marks available","20");
  await aria("Add assessor stamp");
  assert(!current().assessmentStamp,"Over-total grades cannot be saved");
  await gradeInput("Marks earned","15");
  assert(document.querySelector('output[aria-label="Grade percentage"]')?.textContent==="75%","15 out of 20 calculates 75 percent");
  await save("Add assessor stamp","Assessor");

  await click("Competent");
  const secondItem=POE_SECTIONS[0].items[1].id;
  const secondPdf=await PDFDocument.create(); secondPdf.addPage([600,800]); secondPdf.addPage([600,800]);
  const secondDoc:PoeDoc={name:"next-script.pdf",type:"application/pdf",size:100,uploadedAt:new Date().toISOString(),data:await secondPdf.saveAsBase64({dataUri:true})};
  await reviews.saveEvidenceVersion(facilitator,learner.id,secondItem,secondDoc); await tick();
  for (let n=0;n<5;n++) {
    await aria("View next-script.pdf");
    await until(()=>document.querySelectorAll(".poe-pdf-page-shell").length===2,"next PDF has two pages");
    await tick();
    await aria("View script.pdf");
    await until(()=>document.querySelectorAll(".poe-pdf-page-shell").length===1 && document.querySelector(".poe-pdf-draw-layer"),"original PDF reopens");
    assert(current().assessmentStamp?.grade?.earned===15,"Saved stamp and grade preserved during document switches");
  }
  document.body.dataset.result="passed";
  document.getElementById("result")!.textContent="PASS: stamp, mark Competent, switch between one-page and two-page PDFs repeatedly without remounting the POE screen.";
}
test().catch(error=>{document.body.dataset.result="failed";document.getElementById("result")!.textContent=error.stack??String(error);});
