import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'mpact-regional-'));
const mock=`const records=[]; let uploads=0; let cleanups=0; window.regionalTest={records,get uploads(){return uploads},get cleanups(){return cleanups},canUpload:true,failName:null};
const supabase={rpc:async()=>({data:window.regionalTest.canUpload}),from:()=>({
select:()=>({eq:()=>({like:()=>({order:async()=>({data:[...records]})})})}),
insert:(record)=>({select:()=>({single:async()=>{if(record.filename===window.regionalTest.failName)return {error:{message:'Simulated record failure'}};const data={...record,id:crypto.randomUUID(),created_at:new Date().toISOString()};records.push({...data});return {data}}})}),
update:(patch)=>({eq:(_,id)=>({eq:()=>({select:()=>({single:async()=>{Object.assign(records.find(item=>item.id===id),patch);return {data:{id}}}})})})})
}),storage:{from:()=>({upload:async()=>{uploads++;return {}},remove:async()=>{cleanups++;return {}}})}};`;
await build({stdin:{resolveDir:resolve('.'),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client';
import {MpactRegionalDocuments} from './src/components/MpactRegionalDocuments';
const root=createRoot(document.getElementById('fixture'));
const tick=()=>new Promise(resolve=>setTimeout(resolve,70));
const assert=(condition,message)=>{if(!condition)throw Error(message)};
async function click(text){const button=[...document.querySelectorAll('button')].find(item=>item.textContent.includes(text));assert(button,'Button '+text);button.click();await tick();}
async function test(){
 root.render(<MpactRegionalDocuments/>);await tick();await tick();
 assert(document.querySelectorAll('.mpact-folder-tile').length===2,'Two employment groups');
 await click('Employed learners');
 assert(document.querySelectorAll('.mpact-folder-tile').length===9,'Nine operations');
 await click('Atlantis');await click('Trainees Data');await click('Lucky Nkuna');
 assert(document.querySelector('.mpact-regional-upload'),'Admin upload form in learner folder');
 assert(!document.querySelector('select'),'Category uses app dropdown');
 assert(document.querySelector('input[type=file]').hidden,'Native file input hidden behind app button');
 const category=document.querySelector('.nice-select-btn');category.click();await tick();
 [...document.querySelectorAll('[role=option]')].find(option=>option.textContent.trim()==='Registers').click();await tick();
 assert(category.getAttribute('aria-expanded')==='false' && category.textContent.includes('Registers'),'App dropdown selects and closes');
 const panel=document.querySelector('.mpact-regional-panel');const fieldset=document.querySelector('fieldset');
 assert(fieldset.getBoundingClientRect().right<=panel.getBoundingClientRect().right,'Upload controls stay within panel');
 const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File(['test document'],'learner.pdf',{type:'application/pdf'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();
 await click('Upload drafts');
 assert(window.regionalTest.uploads===1,'One file uploaded');
 assert(window.regionalTest.records[0].storage_path.startsWith('mpact/regional/'),'Upload scoped to regional folder');
 assert(window.regionalTest.records[0].title.startsWith('Lucky Nkuna'),'File assigned to selected learner');
 assert(window.regionalTest.records[0].category==='Registers','App dropdown category saved');
 assert(document.querySelector('.mpact-regional-files').textContent.includes('Draft'),'Upload starts as draft');
 await click('Publish');assert(window.regionalTest.records[0].published,'Publish persists');
 await click('Unpublish');assert(!window.regionalTest.records[0].published,'Unpublish persists');
 const batch=new DataTransfer();batch.items.add(new File(['first'],'first.pdf'));batch.items.add(new File(['retry'],'retry.pdf'));input.files=batch.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();window.regionalTest.failName='retry.pdf';
 await click('Upload drafts');assert(window.regionalTest.cleanups===1,'Failed metadata insert cleans up uploaded object');assert(window.regionalTest.records.length===2,'Only successful files recorded');
 window.regionalTest.failName=null;await click('Upload drafts');assert(window.regionalTest.records.length===3,'Retry uploads only remaining files');
 const large=new File(['x'],'large.pdf');Object.defineProperty(large,'size',{value:51*1024*1024});const oversized=new DataTransfer();oversized.items.add(large);input.files=oversized.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();
 const previousUploads=window.regionalTest.uploads;await click('Upload drafts');assert(window.regionalTest.uploads===previousUploads,'Oversized files rejected before upload');

 await click('Regional groups');await click('Unemployed learners');
 assert(document.querySelectorAll('.mpact-folder-tile').length===15,'Unemployed learners preserved');
 await click('Fina Nkuna');assert(!document.querySelector('.mpact-regional-files').textContent.includes('learner.pdf'),'Other learner has no leaked document');
 assert(document.documentElement.scrollWidth<=innerWidth,'Layout fits viewport');
 root.render(null);await tick();window.regionalTest.canUpload=false;root.render(<MpactRegionalDocuments/>);await tick();await tick();
 await click('Unemployed learners');await click('Fina Nkuna');assert(!document.querySelector('.mpact-regional-upload'),'Ordinary clients have no upload control');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: regional hierarchy, learner uploads, draft publication, folder isolation, permissions and responsive layout';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
`},bundle:true,jsx:'automatic',outfile:join(dir,'test.js'),define:{'import.meta.env':'{}'},plugins:[{name:'mock-regional',setup(builder){builder.onLoad({filter:/MpactRegionalDocuments\.tsx$/},args=>({loader:'tsx',contents:readFileSync(args.path,'utf8').replace("import { supabase } from '../lib/supabase';",mock)}));}}]});
writeFileSync(join(dir,'app.css'),['src/styles.css','src/pages/client-portal.css','src/pages/client-mpact.css'].map(path=>readFileSync(path,'utf8')).join('\n'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="client-portal client-mpact client-tab-regional"><div class="client-main-panels" id="fixture"></div></main><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:900});await runBrowserTest(dir,{width:390,height:844});
