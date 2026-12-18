import { build } from "esbuild";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";

const dir = mkdtempSync(join(tmpdir(), "unit-tab-labels-"));
await build({entryPoints: [resolve("scripts/test-unit-tab-labels-browser.tsx")], bundle: true,
  outfile: join(dir, "test.js"), jsx: "automatic", loader: {".svg": "dataurl", ".png": "dataurl", ".ttf": "dataurl"},
  define: {"import.meta.env": "{}"}, plugins: [{name: "fixture-assets", setup(b) {
    b.onLoad({filter: /[\\/]supabase\.ts$/}, () => ({contents: readFileSync('scripts/content-database-fixture.js','utf8'), loader:'js'}));
    b.onResolve({filter: /\?url$/}, args => ({path: args.path, namespace: "test-url"}));
    b.onLoad({filter: /.*/, namespace: "test-url"}, () => ({contents: 'export default "unused-test-worker";', loader: "js"}));
    b.onResolve({filter: /^\//}, args => ({path: resolve("public", args.path.slice(1))}));
    b.onLoad({filter: /[\\/]unitPdfImport\.ts$/}, () => ({contents: `
      export async function importUnitPdf(file, title, progress) {
        progress(1, 2);
        await new Promise(resolve => { globalThis.finishTabPdf = resolve; });
        if (file.name === 'broken.pdf') throw new Error('PDF conversion failed');
        return { title, sourceName: file.name, sections: [{id:'source', title:'Uploaded PDF content', description:'Network resource material from the PDF'}] };
      }
      export const importLearnerGuidePdf = importUnitPdf;
    `, loader: 'js'}));
  }}]});
writeFileSync(join(dir, "index.html"), '<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script>window.onerror=function(m){document.getElementById("result").textContent=String(m);document.body.dataset.result="failed";};</script><script src="test.js"></script></body></html>');
await runBrowserTest(dir, {width: 1440, height: 1000}, {beforeCheck: async (page, command) => {
  async function evaluate(expression) {
    const result=await command(page,'Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function click(expression) {
    const point=await evaluate(`(()=>{const el=${expression};if(!el||el.disabled)throw new Error('Missing or disabled pointer target');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await command(page,'Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await command(page,'Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await command(page,'Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  }
  const status=await evaluate(`new Promise(resolve=>{const check=()=>document.body.dataset.result?resolve(document.body.dataset.result):setTimeout(check,50);check()})`);
  if(status!=='passed')throw new Error(await evaluate(`document.getElementById('result').textContent`));
  await evaluate('globalThis.remountTabFixture()');
  await click(`document.querySelector('.unit-tab-manager-toggle')`);
  await click(`[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Add tab')`);
  await click(`document.querySelector('[aria-label="New tab name"]')`);
  await command(page,'Input.insertText',{text:'Summative pointer test'});
  await click(`[...document.querySelectorAll('button')].find(button=>button.textContent==='Create tab')`);
  const created=await evaluate(`new Promise(resolve=>{let tries=0;const check=()=>{if([...document.querySelectorAll('[role="tab"]')].some(tab=>tab.textContent==='Summative pointer test'&&tab.getAttribute('aria-selected')==='true'))resolve(true);else if(++tries>100)resolve(false);else setTimeout(check,50)};check()})`);
  if(!created)throw new Error('Real pointer click did not create and select the new tab');
  await evaluate(`document.getElementById('result').textContent+='; quota-safe creation, UUID fallback, save error/retry and real pointer submission passed.'`);
}});
