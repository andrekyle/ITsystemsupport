import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { getDocument } from "pdfjs-dist";
import { importUnitPdf } from "../src/lib/unitPdfImport";
import { PDF_WASM_URL } from "../src/lib/formImport";
import { PracticalTask } from "../src/components/PracticalTask";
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
  // Existing uploads keep their source pixels even when their digital layer is damaged.
  model.replica.display="digital";
  const saved:Record<string,string|boolean>={};
  const root=createRoot(document.getElementById("fixture")!);
  flushSync(()=>root.render(<PracticalTask document={model} unitId="114074" storagePrefix="editable-document.practical-tab."
    profile={{id:"learner",name:"Learner",role:"Learner"} as any} values={{}} onChange={(key,value)=>{saved[key]=value;}} />));
  assert(document.querySelectorAll('.replica-page > img').length===4,"Existing Practical Task uploads render preserved pages");
  assert(!document.querySelector('.replica-page.digital'),"Broken converted text does not overlay the original document");
  const input=document.querySelector<HTMLInputElement>('.replica-page input[type="text"]');
  assert(input,"Practical Task exposes editable learner fields");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,"Practical learner");
  input.dispatchEvent(new Event('input',{bubbles:true}));
  assert(Object.keys(saved).some(key=>key.startsWith('editable-document.practical-tab.')),"Answers keep the custom tab's separate storage namespace");
  document.body.dataset.result="passed";
  document.getElementById("result")!.textContent="PASS: Actual 114074 Practical Task: four pixel-identical PDF pages, editable fields, existing-upload repair and isolated tab answers.";
}
test().catch(error=>{document.body.dataset.result="failed";document.getElementById("result")!.textContent=String(error);});
