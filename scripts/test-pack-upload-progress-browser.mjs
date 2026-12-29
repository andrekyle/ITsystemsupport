import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'pack-upload-progress-'));
const entry = `
import {createRoot} from 'react-dom/client';
import {OnboardingPage} from './src/pages/Onboarding';
import {persistOnboardingPacks,loadOnboardingPacks} from './src/lib/onboardingStorage';
import './src/styles.css';
const tick=()=>new Promise(resolve=>setTimeout(resolve,35));
const assert=(value,message)=>{if(!value)throw Error(message)};
const until=async check=>{for(let i=0;i<150;i++){if(check())return;await tick()}throw Error('Timed out: '+document.body.textContent)};
const click=text=>{const button=[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===text);assert(button,'Missing '+text);button.click()};
const percentage=()=>Number(document.querySelector('.ob-upload-modal progress').value);
const status=()=>document.querySelector('.ob-upload-modal .ob-upload-progress').textContent;
async function choose(){click('Upload pack');await tick();const saqa=document.querySelector('#upload-pack-saqa-id');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(saqa,'101321');saqa.dispatchEvent(new Event('input',{bubbles:true}));await tick();document.querySelector('.ob-upload-modal [role=switch]').click();await tick();const packName=document.querySelector('#upload-pack-name');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(packName,'Qualification');packName.dispatchEvent(new Event('input',{bubbles:true}));await tick();const input=document.querySelector('.ob-upload-modal input[type=file]');const transfer=new DataTransfer();for(const [name,size] of [['One.txt',1024],['Two.txt',3072]]){const file=new File(['x'.repeat(size)],name,{type:'text/plain'});Object.defineProperty(file,'webkitRelativePath',{value:'Qualification/Module 1/'+name});transfer.items.add(file)}input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();click('Upload 2 files')}
(async()=>{try{
 localStorage.clear();await persistOnboardingPacks([]);window.__uploadTasks=[];
 let release;window.__saveGate=new Promise(resolve=>release=resolve);let navigated=0;
 createRoot(document.getElementById('root')).render(<OnboardingPage profile={{id:'admin',name:'Admin',role:'Admin',createdAt:'2026-12-10'}} route={{page:'onboarding'}} navigate={()=>navigated++}/>);
 await until(()=>document.querySelector('.ob-toolbar-actions'));await choose();await until(()=>window.__uploadTasks.length===1);
 window.__uploadTasks[0].progress(50);await tick();
 assert(percentage()===12,'Overall percentage is weighted by file bytes');
 assert(status().includes('0 of 2 files uploaded')&&status().includes('One.txt (50%)'),'Show completed count and current file percentage');
 const footer=document.querySelector('.ob-upload-modal .modal-actions').getBoundingClientRect();
 assert(footer.top>=0&&footer.bottom<=innerHeight+1,'Progress and upload controls stay inside the viewport');
 window.__uploadTasks[0].finish();await until(()=>window.__uploadTasks.length===2);
 window.__uploadTasks[1].progress(25);await tick();
 assert(percentage()===43&&status().includes('1 of 2 files uploaded'),'Progress advances during the next file transfer');
 window.__uploadTasks[1].finish();await until(()=>status().includes('Saving pack'));
 assert(percentage()===100&&status().includes('2 of 2 files uploaded'),'Show completed transfers while saving the pack');
 assert(navigated===0&&document.querySelector('.ob-upload-modal .btn.solid').disabled,'Do not report completion until the pack is saved');
 release();await until(()=>navigated===1);assert(!document.querySelector('.ob-upload-modal'),'Successful save closes upload dialog');assert((await loadOnboardingPacks())[0].saqaId==='101321','Upload saves the separate SAQA ID');
 window.__saveGate=null;await choose();await until(()=>window.__uploadTasks.length===3);
 window.__uploadTasks[2].fail();await until(()=>window.__uploadTasks.length===4);
 window.__uploadTasks[3].progress(50);await tick();
 assert(percentage()===37&&status().includes('1 file failed')&&status().includes('0 of 2 files uploaded'),'Failures are not counted as successful uploads');
 window.__uploadTasks[3].finish();await until(()=>navigated===2);
 const saved=await loadOnboardingPacks();assert(saved.some(pack=>pack.files.length===1),'Partial upload saves only successful files');
 await choose();await until(()=>window.__uploadTasks.length===5);window.__uploadTasks[4].fail();await until(()=>window.__uploadTasks.length===6);window.__uploadTasks[5].fail();
 await until(()=>document.querySelector('.ob-upload-modal [role=alert]'));
 assert(status().includes('2 files failed')&&percentage()===0,'Failed uploads show accurate counts and percentages');
 assert(!document.querySelector('.ob-upload-modal .btn.solid').disabled,'Failed uploads allow retry');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: live byte-weighted percentages, file counts, current-file progress, visible mobile controls, saving state, partial failures and retry.';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
await build({
  stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'pack-progress-test.tsx', loader: 'tsx' },
  bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic',
  external: ['/chat-wallpaper-*.svg', '/discovery/*', '/fonts/*', '/images/*'], loader: { '.svg': 'dataurl' }, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'controlled-uploads', setup(builder) {
    builder.onLoad({ filter: /[/\\]src[/\\]lib[/\\]files\.ts$/ }, args => ({ loader: 'ts', contents: readFileSync(args.path, 'utf8').replace('  const meta = {', `
      if (window.__uploadTasks) return new Promise((resolve,reject) => {
        window.__uploadTasks.push({progress: value=>onProgress?.(value), finish:()=>resolve({name:file.name,type:file.type,size:file.size,data:'data:text/plain;base64,eA==',uploadedAt:new Date().toISOString()}),fail:()=>reject(new Error('Upload failed for '+file.name))});
      });
      const meta = {`) }));
    builder.onLoad({ filter: /[/\\]src[/\\]store\.ts$/ }, args => ({ loader: 'ts', contents: readFileSync(args.path, 'utf8').replace('await commit((fresh) => [pack, ...fresh]);', 'if (window.__saveGate) await window.__saveGate; await commit((fresh) => [pack, ...fresh]);') }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1200, height: 900 });
await runBrowserTest(dir, { width: 390, height: 700 });
