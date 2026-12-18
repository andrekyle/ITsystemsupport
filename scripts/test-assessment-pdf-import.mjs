import { build } from 'esbuild';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { runBrowserTest } from './browser-test-runner.mjs';
import sharp from 'sharp';

const dir = mkdtempSync(join(tmpdir(), 'assessment-pdf-import-'));
const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
for (const [index,text] of ['ASSESSMENT INSTRUMENT\nUNIT STANDARD 114046\nTask 1: Identify physical components of LAN.', 'Specific outcome 2\nTask 1: Explain network access control.\nFINAL PAGE TASK'].entries()) {
  if(index===1){
    pdf.addPage();
    const scan=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><text x="40" y="80" font-size="20">Question 2: Explain network standards. (5 marks)</text></svg>')).png().toBuffer();
    const image=await pdf.embedPng(scan);pdf.addPage([600,800]).drawImage(image,{x:0,y:0,width:600,height:800});
  }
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
 let ocrCalls=0;
 window.fetch=(input,init)=>{
   if(String(input)==='/api/read-assessment-page'){
     ocrCalls++;const body=JSON.parse(init.body);
     assert(body.pageNumber===3&&body.image.startsWith('data:image/jpeg;base64,'),'Only the scanned page is sent for transcription');
     return Promise.resolve(Response.json({text:'Question 2: Explain network standards. (5 marks)',blank:false}));
   }
   assert(!String(input).includes('/api/'),'No AI layout conversion is needed');return originalFetch(input,init)
 };
 const imported=await importAssessmentGuidePdf(file,'Network assessment',(done,total)=>progress.push([done,total]));
 assert(imported.sourcePageCount===4,'Every PDF page, including blank and scanned pages, is read');
 assert(imported.sourceText.includes('[Blank source page 2]'),'A blank page preserves its source position without blocking import');
 assert(imported.sourceText.includes('Question 2: Explain network standards. (5 marks)'),'Scanned questions and marks are preserved');
 assert(ocrCalls===1,'Blank and text-based pages do not request OCR');
 assert(imported.sourceText.includes('Identify physical components of LAN.'),'Original questions are preserved');
 assert(imported.sourceText.endsWith('FINAL PAGE TASK'),'The final source page is retained');
 assert(JSON.stringify(progress)===JSON.stringify([[0,4],[1,4],[2,4],[3,4],[4,4]]),'Page progress reports real page counts');
 assert(!imported.replica,'Structured assessment does not require uploaded image replicas');
 validateUnitContent({lesson:[],exercises:[],assignments:[],quiz:[],learnerWorkbook:imported},false);
 let rejected=false;try{await importAssessmentGuidePdf(new File(['x'],'wrong.txt',{type:'text/plain'}),'Invalid')}catch{rejected=true}
 assert(rejected,'Non-PDF files are rejected');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: real PDF text extraction, complete page order, page progress, source validation and no AI layout prerequisite.';
}catch(error){globalThis.document.body.dataset.result='failed';globalThis.document.getElementById('result').textContent=error.stack}})();`;
await build({ stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'assessment-pdf-test.ts', loader: 'ts' }, bundle: true, format: 'esm', outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' }, plugins: [{ name: 'worker', setup(builder) {
  builder.onLoad({filter:/[\\/]authenticatedApiFetch\.ts$/},()=>({contents:'export const authenticatedApiFetch = (...args) => fetch(...args);',loader:'js'}));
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
