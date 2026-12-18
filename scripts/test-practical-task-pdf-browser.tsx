import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { getDocument } from "pdfjs-dist";
import { importUnitPdf } from "../src/lib/unitPdfImport";
import { PDF_WASM_URL } from "../src/lib/formImport";
import { ANNOTATIONS_KEY } from "../src/lib/formSchema";
import { PracticalTask } from "../src/components/PracticalTask";
import { completePracticalTaskFields } from "../src/lib/practicalTaskFields";
import "../src/styles.css";

function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
async function test() {
  const file = new File([await (await fetch("practical.pdf")).arrayBuffer()], "SAQA-114074  - Practical task.pdf", {type:"application/pdf"});
  const model = await importUnitPdf(file, "Practical Task");
  assert(model.replica?.display === "image" && model.sourcePageCount === 4, "Practical Task retains all four source pages");
  const loading = getDocument({data:new Uint8Array(await file.arrayBuffer()),wasmUrl:PDF_WASM_URL,stopAtErrors:true});
  const pdf = await loading.promise;
  try {
    for (let index=0;index<pdf.numPages;index++) {
      const page = await pdf.getPage(index+1);
      const base = page.getViewport({scale:1});
      const viewport = page.getViewport({scale:1654/Math.max(base.width,base.height)});
      const canvas = document.createElement("canvas");
      canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(viewport.height);
      await page.render({canvas,canvasContext:canvas.getContext("2d")!,viewport,intent:"print",background:"#ffffff"}).promise;
      assert(model.replica.pages[index].src===canvas.toDataURL("image/png"),`Page ${index+1} preserves the exact source artwork, text and tables`);
    }
  } finally { await loading.destroy(); }
  assert(model.replica.sections.flatMap(section=>section.fields).length>10,"Original answer areas remain editable");
  const completed=await completePracticalTaskFields(model.replica);
  const checklistFields=completed.sections.flatMap(section=>section.fields).filter(field=>field.placement?.page===3);
  for (const y of [0.174,0.23,0.30,0.367,0.62,0.66,0.691,0.714,0.737]) {
    for (const x of [0.44,0.48,0.535,0.57,0.62,0.675,0.8]) {
      assert(checklistFields.some(field=>{const box=field.placement?.box;return box && x>box.x && x<box.x+box.w && y>box.y && y<box.y+box.h;}),`Checklist cell at ${x},${y} has a directly editable field`);
    }
  }
  // Existing uploads keep their source pixels even when their digital layer is damaged.
  model.replica.display="digital";
  const saved:Record<string,string|boolean>={};
  const root=createRoot(document.getElementById("fixture")!);
  flushSync(()=>root.render(<PracticalTask document={model} unitId="114074" storagePrefix="editable-document.practical-tab."
    profile={{id:"learner",name:"Learner",role:"Learner"} as any} values={{}} onChange={(key,value)=>{saved[key]=value;}} />));
  for(let attempt=0;attempt<100 && (document.querySelectorAll('.replica-page')[2]?.querySelectorAll('.replica-field').length??0)<checklistFields.length;attempt++) await new Promise(resolve=>setTimeout(resolve,30));
  assert(document.querySelectorAll('.replica-page > img').length===4,"Existing Practical Task uploads render preserved pages");
  assert(!document.querySelector('.replica-page.digital'),"Broken converted text does not overlay the original document");
  assert(!document.querySelector('.replica-page input[readonly],.replica-page input:disabled,.replica-page textarea:disabled'),"Every Practical Task field is editable, including signatures");
  const input=document.querySelector<HTMLInputElement>('.replica-page input[type="text"]');
  assert(input,"Practical Task exposes editable learner fields");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,"Practical learner");
  input.dispatchEvent(new Event('input',{bubbles:true}));
  assert(Object.keys(saved).some(key=>key.startsWith('editable-document.practical-tab.')),"Answers keep the custom tab's separate storage namespace");
  for (const signature of document.querySelectorAll<HTMLInputElement>('.paper-signature')) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(signature,"Test signature");
    signature.dispatchEvent(new Event('input',{bubbles:true}));
  }
  const signatureIds=model.replica.sections.flatMap(section=>section.fields).filter(field=>field.type==='signature').map(field=>field.id);
  const answers=JSON.parse(String(saved['editable-document.practical-tab.replica.answers']));
  assert(signatureIds.every(id=>answers[id]==='Test signature'),"All signature fields accept and save edits");
  const paper=document.querySelector<HTMLElement>('.replica-page')!;
  const rect=paper.getBoundingClientRect();
  flushSync(()=>paper.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+rect.width*0.5,clientY:rect.top+rect.height*0.5})));
  const extra=document.querySelector<HTMLInputElement>('.fill-text');
  assert(extra,"Clicking an undetected answer space creates an editable field without selecting a tool");
  assert(!document.querySelector('[aria-label="Fill and sign"],.fill-bar,.fill-grip,.fill-handle,.fill-remove'),"Direct field editing shows no Fill and sign toolbar or mark controls");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(extra,"Previously missing answer");
  flushSync(()=>extra.dispatchEvent(new Event('input',{bubbles:true})));
  const latest=JSON.parse(String(saved['editable-document.practical-tab.replica.answers']));
  assert(JSON.parse(latest[ANNOTATIONS_KEY]).some((item:any)=>item.text==='Previously missing answer'),"Answers entered in missed spaces are saved with the tab's other fields");
  document.body.dataset.result="passed";
  document.getElementById("result")!.textContent="PASS: Actual 114074 Practical Task: four pixel-identical PDF pages, editable fields, existing-upload repair and isolated tab answers.";
  (globalThis as any).practicalAnswers=saved;
}
test().catch(error=>{document.body.dataset.result="failed";document.getElementById("result")!.textContent=String(error);});
