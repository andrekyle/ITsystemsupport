import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";

const dir = mkdtempSync(join(tmpdir(), "unit-tab-labels-"));
await build({entryPoints: [resolve("scripts/test-unit-tab-labels-browser.tsx")], bundle: true,
  outfile: join(dir, "test.js"), jsx: "automatic", loader: {".svg": "dataurl", ".png": "dataurl", ".ttf": "dataurl"},
  define: {"import.meta.env": "{}"}, plugins: [{name: "fixture-assets", setup(b) {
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
await runBrowserTest(dir, {width: 1440, height: 1000});
