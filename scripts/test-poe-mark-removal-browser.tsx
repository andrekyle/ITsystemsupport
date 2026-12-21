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
async function place(x: number, y: number, rightClick = false) {
  await until(()=>document.querySelector(".poe-pdf-draw-layer"),"annotation layer ready");
  const layer = document.querySelector(".poe-pdf-draw-layer")!;
  const r = layer.getBoundingClientRect();
  layer.dispatchEvent(new MouseEvent(rightClick ? "contextmenu" : "click", { bubbles: true, cancelable: true, button: rightClick ? 2 : 0, clientX: r.left + r.width*x, clientY:r.top+r.height*y }));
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
  await aria("Place Assessor (Red) checkmarks and crosses"); await place(.3,.2);
  await place(.6,.4,true);
  assert(document.querySelectorAll(".poe-pdf-mark").length===2,"Check and cross placed");
  await aria("Undo last mark");
  assert(document.querySelectorAll(".poe-pdf-mark").length===1,"Undo removes the latest cross only");
  await aria("Redo last mark");
  assert(document.querySelectorAll(".poe-pdf-mark").length===2,"Redo restores undone cross");
  await aria("Undo last mark"); await place(.6,.4,true);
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
  const graded=current().assessmentStamp!;
  assert(graded.grade?.earned===15 && graded.grade?.possible===20,"Grade persists with saved PDF");
  const gradedPdf=await pdfjs.getDocument({data:await fetch(graded.data!).then(r=>r.arrayBuffer())}).promise;
  const gradeText=await (await gradedPdf.getPage(1)).getTextContent();
  assert(gradeText.items.some(item=>"str" in item && item.str.includes("15/20 (75%)")),"PDF stamp includes calculated grade");
  await gradedPdf.cleanup();
  await gradeInput("Marks earned","16");
  await aria("Add assessor stamp"); await until(()=>current().assessmentStamp!==graded,"updated grade");
  const first=current().assessmentStamp!;
  assert(first.grade?.earned===16 && first.annotations?.marks.length===2,"Updating grade preserves existing marks");
  assert(first.annotations?.marks.length===2,"Saved both editable marks");
  assert(first.annotations?.marks[0].kind === "check" && first.annotations?.marks[1].kind === "cross", "Left-click saves a check and right-click saves a cross without switching tools");
  const before=await pixels(first,"red"); assert(before>100,"Exported PDF contains real red marks");
  await render(facilitator); await open(assessor);
  await aria("Remove marks");
  await until(()=>document.querySelectorAll(".poe-pdf-mark").length===2,"restored saved marks");
  document.querySelector(".poe-pdf-mark-hit-area")!.dispatchEvent(new MouseEvent("click",{bubbles:true})); await tick();
  await until(()=>document.querySelectorAll(".poe-pdf-mark").length===1,"Selected check removed, cross retained");
  await autoSaved();
  await aria("Undo last mark");
  await autoSaved();
  assert(document.querySelectorAll(".poe-pdf-mark").length===2,"Undo restores erased check");
  await aria("Redo last mark");
  assert(document.querySelectorAll(".poe-pdf-mark").length===1,"Redo reapplies erasure");
  await autoSaved();
  const second=current().assessmentStamp!;
  assert(second.annotations?.marks[0].kind==="cross","Cross remains after saving");
  const after=await pixels(second,"red"); assert(after>0 && after<before,"Export actually removes selected mark");
  assert(await pixels(first,"red")===before,"Earlier signed PDF unchanged");
  reviews.setReview(assessor,learner.id,item,"competent"); await tick();
  await render(assessor); await click("Send to moderator");
  await open(moderator);
  await aria("Remove marks");
  assert(document.querySelectorAll(".poe-pdf-mark").length===0,"Moderator cannot edit assessor saved annotations");
  assert(!document.querySelector('button[aria-label="Save mark corrections"]'),"Assessor source is not opened for moderator editing");
  await aria("Place Moderator (Green) checkmarks and crosses"); await place(.5,.25);
  await gradeInput("Marks earned","12");
  assert(document.querySelector('output[aria-label="Grade percentage"]')?.textContent==="60%","Moderator can revise assessor grade");
  await save("Add moderator stamp","Moderator");
  assert(current().assessmentStamp!.grade?.earned===16,"Original assessor grade is unchanged");
  assert(current().moderationStamp!.grade?.earned===12,"Moderator grade saved separately");
  await gradeInput("Marks earned","13");
  await save("Add moderator stamp","Moderator");
  assert(current().moderationStamp!.grade?.earned===13 && current().moderationStamp!.annotations?.marks.length===1,"Moderator grade revision preserves annotations");
  const moderationPdf=await pdfjs.getDocument({data:await fetch(current().moderationStamp!.data!).then(r=>r.arrayBuffer())}).promise;
  const moderationText=await (await moderationPdf.getPage(1)).getTextContent();
  assert(moderationText.items.some(item=>"str" in item && item.str.includes("13/20 (65%)")),"Revised grade appears in moderator stamp");
  assert(moderationText.items.some(item=>"str" in item && item.str.includes("16/20 (80%)")),"Assessor grade remains in original stamp");
  await moderationPdf.cleanup();
  const mod=current().moderationStamp!;
  assert(await pixels(mod,"red")===after,"Moderator retains assessor marks");
  assert(await pixels(mod,"green")>0,"Moderator annotation exported");
  await aria("Remove marks");
  await until(()=>document.querySelectorAll(".poe-pdf-mark").length===1,"moderator own mark restored");
  document.querySelector(".poe-pdf-mark-hit-area")!.dispatchEvent(new MouseEvent("click",{bubbles:true})); await tick();
  await autoSaved();
  assert(await pixels(current().moderationStamp!,"red")===after,"Removing moderator marks preserves assessor markings");
  assert(await pixels(current().moderationStamp!,"green")===await pixels(second,"green"),"Moderator removal returns to assessor PDF pixels");
  reviews.setModeration(moderator,learner.id,item,"returned","Remove the incorrect cross"); await tick();
  await render(moderator); await returnWork("Return to assessor");
  await open(assessor);
  assert(document.querySelector<HTMLInputElement>('input[aria-label="Marks earned"]')?.value==="16","Returned work restores the assessor previous grade");
  await gradeInput("Marks earned","14");
  assert(!document.body.textContent?.includes("Final grade:"),"Returned work is not final");
  await aria("Remove marks");
  await until(()=>document.querySelectorAll(".poe-pdf-mark").length===1,"returned assessor marks recovered");
  document.querySelector(".poe-pdf-mark-hit-area")!.dispatchEvent(new MouseEvent("click",{bubbles:true})); await tick();
  await autoSaved();
  const third=current().assessmentStamp!;
  assert(third.grade?.earned===14,"Assessor revised grade persists after moderator return");
  assert(third.annotations?.marks.length===0,"Removing every mark persists");
  assert(await pixels(third,"red")===await pixels(original,"red"),"Export returns to original pixels after deleting all marks");
  assert(await pixels(mod,"green")>0,"Moderator feedback version unchanged");
  await aria("Handwritten note"); await place(.25,.45);
  const noteInput=document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Handwritten note"]')!;
  assert(noteInput,"Clicking paper opens the note editor");
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(noteInput,"Please explain this answer");
  noteInput.dispatchEvent(new Event("input",{bubbles:true})); await tick();
  const beforeNote=current().assessmentStamp;
  await aria("Add handwritten note");
  await until(()=>current().assessmentStamp!==beforeNote,"handwriting saved");
  assert(current().assessmentStamp?.annotations?.comments.some(c=>c.handwritten && c.text==="Please explain this answer"),"Handwriting metadata persists");
  assert(await pixels(current().assessmentStamp!,"red")>await pixels(third,"red"),"Handwriting is embedded in the saved PDF");
  await aria("Undo last mark"); await autoSaved();
  assert(!current().assessmentStamp!.annotations!.comments.some(c=>c.handwritten),"Undo removes added note");
  await aria("Redo last mark"); await autoSaved();
  assert(current().assessmentStamp!.annotations!.comments.some(c=>c.handwritten),"Redo restores added note");
  await aria("Remove note"); await autoSaved();
  assert(!current().assessmentStamp!.annotations!.comments.some(c=>c.handwritten),"Remove button deletes saved text");
  assert(await pixels(current().assessmentStamp!,"red")===await pixels(third,"red"),"Removed note disappears from exported PDF");
  await aria("Undo last mark"); await autoSaved();
  assert(current().assessmentStamp!.annotations!.comments.some(c=>c.handwritten),"Undo restores deleted text");
  const savedNote=current().assessmentStamp!.annotations!.comments.find(c=>c.handwritten)!;
  const beforeMove=current().assessmentStamp;
  const movable=document.querySelector<HTMLElement>('[aria-label="Move handwritten note"]')!;
  assert(movable,"Placed note can be repositioned");
  movable.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));
  await until(()=>current().assessmentStamp!==beforeMove,"moved note auto-saved");
  assert(current().assessmentStamp!.annotations!.comments.find(c=>c.handwritten)!.x===savedNote.x+2,"Moved position persists in saved PDF metadata");
  reviews.setReview(assessor,learner.id,item,"competent"); await tick();
  await render(assessor); await click("Send to moderator");
  await open(moderator);
  await aria("Handwritten note"); await place(.6,.3);
  const internalInput=document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Handwritten note"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(internalInput,"Internal moderation note");
  internalInput.dispatchEvent(new Event("input",{bubbles:true})); await tick();
  await aria("Add handwritten note");
  await save("Add moderator stamp","Moderator");
  assert(current().moderationStamp!.annotations!.comments.some(c=>c.text==="Internal moderation note" && c.colorId==="qmsModerator"),"Internal moderation notes default to green");
  await aria("Place External moderator (Purple) checkmarks and crosses");
  await aria("Handwritten note"); await place(.6,.4);
  if (!document.querySelector('textarea[aria-label="Handwritten note"]')) { await tick(); await place(.6,.4); }
  await until(()=>document.querySelector('textarea[aria-label="Handwritten note"]'),"external note editor");
  const externalInput=document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Handwritten note"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(externalInput,"External moderation note");
  externalInput.dispatchEvent(new Event("input",{bubbles:true})); await tick();
  const beforeExternal=current().moderationStamp;
  await aria("Add handwritten note");
  await until(()=>current().moderationStamp!==beforeExternal,"external note saved");
  assert(current().moderationStamp!.annotations!.comments.some(c=>c.text==="External moderation note" && c.colorId==="qmsExternal"),"External moderation notes use purple");
  reviews.setModeration(moderator,learner.id,item,"confirmed"); await tick();
  await render(moderator); await click("Complete moderation");
  assert(workflow.records[learner.id].status==="moderated","Full round completes");
  await open(moderator);
  assert(document.querySelector(".poe-grade-editor")?.textContent?.includes("Final grade: 14/20"),"Final approved grade shown after moderation");
  assert(!document.querySelector('input[aria-label="Marks earned"]'),"Final approved grade is read-only");
  assert(document.querySelector(".poe-item-moderation-panel")?.textContent?.includes("Moderation is complete. These decisions are read-only."),"Completed moderation is not described as awaiting assessor submission");
  await aria("Document version");
  const historical = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(e=>e.textContent?.includes("Moderator V1"));
  assert(historical,"Prior moderation version available"); historical!.click(); await tick();
  assert(!document.querySelector('button[aria-label="Remove marks"]'),"Historical versions cannot be erased");
  document.body.dataset.result="passed";
  document.getElementById("result")!.textContent="PASS: real PDF checks/crosses, save/reopen, selective removal, zero-mark save, rendered export pixel verification, immutable history, moderator feedback, assessor correction and resubmission, final moderation.";
}
test().catch(error=>{document.body.dataset.result="failed";document.getElementById("result")!.textContent=error.stack??String(error);});


