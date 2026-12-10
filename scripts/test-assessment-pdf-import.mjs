import { build } from 'esbuild';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'assessment-pdf-import-'));
const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
for (const text of ['ASSESSMENT INSTRUMENT\nUNIT STANDARD 114046\nTask 1: Identify physical components of LAN.', 'Specific outcome 2\nTask 1: Explain network access control.\nFINAL PAGE TASK']) {
  pdf.addPage().drawText(text, { x: 40, y: 700, font, size: 14 });
}
const encoded = Buffer.from(await pdf.save()).toString('base64');
copyFileSync(resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(dir, 'pdf.worker.mjs'));
const entry = `
import {importAssessmentGuidePdf} from './src/lib/assessmentGuideImport';
import {validateUnitContent} from './src/lib/unitBuilder';
const assert=(ok,message)=>{if(!ok)throw Error(message)};
(async()=>{try{
 const file = new File([Uint8Array.from(atob(${JSON.stringify(encoded)}),c=>c.charCodeAt(0))], 'assessment.pdf', {type:'application/pdf'});
 const progress=[];
 const originalFetch=fetch;
 window.fetch=(input,init)=>{assert(!String(input).includes('/api/'),'Reading a PDF must not run AI layout conversion');return originalFetch(input,init)};
 const imported=await importAssessmentGuidePdf(file,'Network assessment',(done,total)=>progress.push([done,total]));
 assert(imported.sourcePageCount===2,'Every PDF page is read');
 assert(imported.sourceText.includes('Identify physical components of LAN.'),'Original questions are preserved');
 assert(imported.sourceText.endsWith('FINAL PAGE TASK'),'The final source page is retained');
 assert(JSON.stringify(progress)===JSON.stringify([[0,2],[1,2],[2,2]]),'Page progress reports real page counts');
 assert(!imported.replica,'Structured assessment does not require uploaded image replicas');
 validateUnitContent({lesson:[],exercises:[],assignments:[],quiz:[],learnerWorkbook:imported},false);
 let rejected=false;try{await importAssessmentGuidePdf(new File(['x'],'wrong.txt',{type:'text/plain'}),'Invalid')}catch{rejected=true}
 assert(rejected,'Non-PDF files are rejected');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: real PDF text extraction, complete page order, page progress, source validation and no AI layout prerequisite.';
}catch(error){globalThis.document.body.dataset.result='failed';globalThis.document.getElementById('result').textContent=error.stack}})();`;
await build({ stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'assessment-pdf-test.ts', loader: 'ts' }, bundle: true, format: 'esm', outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' }, plugins: [{ name: 'worker', setup(builder) {
  builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'worker-url' }));
  builder.onLoad({ filter: /.*/, namespace: 'worker-url' }, () => ({ contents: 'export default "./pdf.worker.mjs";', loader: 'js' }));
} }] });
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body><pre id="result">Reading PDF</pre><script type="module" src="test.js"></script></body></html>');
const server = createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!['index.html', 'test.js', 'pdf.worker.mjs'].includes(name)) { response.writeHead(404).end(); return; }
  response.setHeader('Content-Type', name.endsWith('html') ? 'text/html' : 'text/javascript');
  response.end(readFileSync(join(dir, name)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try { await runBrowserTest(dir, { width: 1280, height: 900 }, { url: `http://127.0.0.1:${server.address().port}/` }); }
finally { server.close(); }
