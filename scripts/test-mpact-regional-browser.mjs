import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'mpact-regional-'));
const mock=`const records=[]; let uploads=0; let cleanups=0; window.regionalTest={records,get uploads(){return uploads},get cleanups(){return cleanups},canUpload:true,failName:null,storageFailures:0,loseSaveResponse:false};
const supabase={rpc:async()=>({data:window.regionalTest.canUpload}),from:()=>({
select:()=>({eq:()=>({like:()=>({order:async()=>({data:[...records]})})})}),
upsert:(record)=>({select:()=>({single:async()=>{if(record.filename===window.regionalTest.failName)return {error:{message:'Simulated record failure'}};const data={...record,created_at:new Date().toISOString()};const index=records.findIndex(r=>r.id===record.id);if(index<0)records.push({...data});else records[index]={...data};if(window.regionalTest.loseSaveResponse){window.regionalTest.loseSaveResponse=false;return {error:{message:'HTTP 520 error'}};}return {data}}})}),
delete:()=>({eq:(_,id)=>({eq:()=>({select:()=>({single:async()=>{const index=records.findIndex(item=>item.id===id);if(index<0)return {error:{message:'Not found'}};records.splice(index,1);return {data:{id}}}})})})}),
update:(patch)=>({eq:(_,id)=>({eq:()=>({select:()=>({single:async()=>{Object.assign(records.find(item=>item.id===id),patch);return {data:{id}}}})})})})
}),storage:{from:()=>({download:async()=>({data:new Blob(['preview'],{type:'application/pdf'})}),upload:async()=>{uploads++;if(window.regionalTest.storageFailures>0){window.regionalTest.storageFailures--;return {error:{statusCode:'520',message:'HTTP 520 error'}};}return {}},remove:async()=>{cleanups++;return {}}})}};`;
await build({stdin:{resolveDir:resolve('.'),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client';
import JSZip from 'jszip';
import {MpactRegionalDocuments} from './src/components/MpactRegionalDocuments';
const root=createRoot(document.getElementById('fixture'));
const tick=()=>new Promise(resolve=>setTimeout(resolve,70));
const assert=(condition,message)=>{if(!condition)throw Error(message)};
async function click(text){const button=[...document.querySelectorAll('button')].find(item=>item.textContent.includes(text));assert(button,'Button '+text);button.click();await tick();}
async function test(){
 root.render(<MpactRegionalDocuments/>);await tick();await tick();
 assert(document.querySelectorAll('.mpact-folder-tile').length===2,'Two employment groups');
 await click('Employed learners');
 for(let i=0;i<30&&!document.querySelector('.regional-map-canvas');i++)await tick();
 assert(document.querySelectorAll('.regional-map-locations button').length===9,'Nine operations on the map');
 assert(document.querySelector('.leaflet-control-attribution').textContent.includes('OpenStreetMap'),'Map attribution visible');
 const search=document.querySelector('input[placeholder="Find a learner or operation"]');
 async function searchFor(value){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,value);search.dispatchEvent(new Event('input',{bubbles:true}));await tick();}
 await searchFor('Lucky');assert(document.querySelectorAll('.regional-map-locations button').length===1&&document.querySelector('.regional-map-locations').textContent.includes('Atlantis'),'Learner search finds its operation');
 await searchFor('no-such-operation');assert(document.querySelector('.regional-map-empty'),'Empty search state');await searchFor('');
 await click('Regions');assert(document.querySelectorAll('.regional-pin').length===5,'Five province groupings');
 await click('Learner density');assert(document.querySelector('.leaflet-overlay-pane path'),'Density circles rendered');
 await click('Operations');await click('Folder view');
 assert(document.querySelectorAll('.mpact-folder-tile').length===9,'Folder view retains nine operations');
 await click('Map view');for(let i=0;i<30&&!document.querySelector('.regional-map-canvas');i++)await tick();
 await click('Atlantis');assert(document.querySelector('[aria-label="Selected operation"]'),'Map operation detail opens');await click('Open folders');await click('Trainees Data');await click('Lucky Nkuna');
 assert(!document.querySelector('dialog:modal'),'Learner table remains interactive');await click('Zizipho Magalela');assert(document.querySelector('#mpact-learner-title').textContent==='Zizipho Magalela','Switch learners without closing panel');await click('Lucky Nkuna');
 assert(!document.querySelector('.mpact-regional-upload'),'Upload form collapsed initially');
 assert(!document.querySelector('.mpact-induction-checklist input[type=checkbox]'),'Checkboxes removed');
 await click('Affidavit');const picker=document.querySelector('[aria-label="Upload checklist documents"]');picker.dispatchEvent(new Event('cancel',{bubbles:true}));window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await tick();assert(document.querySelector('dialog[open]') && document.querySelector('#mpact-learner-title').textContent==='Lucky Nkuna','Cancelling file picker preserves current learner panel');

 await click('Upload documents');
 assert(document.querySelector('.mpact-regional-upload'),'Admin upload form in learner folder');
 assert(!document.querySelector('select'),'Category uses app dropdown');
 assert(document.querySelector('input[type=file]').hidden,'Native file input hidden behind app button');
 const category=document.querySelector('.nice-select-btn');category.click();await tick();
 [...document.querySelectorAll('[role=option]')].find(option=>option.textContent.trim()==='Registers').click();await tick();
 assert(category.getAttribute('aria-expanded')==='false' && category.textContent.includes('Registers'),'App dropdown selects and closes');
 assert(document.querySelector('dialog[open]'),'Learner opens in side panel');assert(getComputedStyle(document.querySelector('.client-page-heading')).display==='none','Heading hidden for selected learner');assert(getComputedStyle(document.querySelector('.client-preview-notice')).display==='none','Provider notice hidden');assert(getComputedStyle(document.querySelector('.client-tab-label')).display==='none','Sidebar collapsed to icons');
 assert(!document.querySelector('.mpact-document-preview'),'No blank viewer before selecting a file');assert(document.querySelector('.mpact-candidate-name').textContent.includes('Lucky Nkuna'),'Candidate name below header');assert(document.querySelector('.mpact-induction-checklist thead').textContent.includes('Document'),'Document column heading');
 const sidebar=document.querySelector('.mpact-document-sidebar');assert(sidebar.getBoundingClientRect().width<=500 && sidebar.getBoundingClientRect().width>=Math.min(innerWidth-4,498),'File list is bounded and responsive before preview');
 const panel=document.querySelector('.mpact-learner-drawer');const fieldset=document.querySelector('fieldset');
 assert(fieldset.getBoundingClientRect().right<=panel.getBoundingClientRect().right,'Upload controls stay within panel');
 const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File(['test document'],'learner.pdf',{type:'application/pdf'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();
 await click('Upload files');
 assert(window.regionalTest.uploads===1,'One file uploaded');
 assert(window.regionalTest.records[0].storage_path.startsWith('mpact/regional/'),'Upload scoped to regional folder');
 assert(window.regionalTest.records[0].title.startsWith('Lucky Nkuna'),'File assigned to selected learner');
 assert(window.regionalTest.records[0].category==='Registers','App dropdown category saved');
 assert(window.regionalTest.records[0].published,'Upload is shared with portal readers');assert(!document.querySelector('.mpact-uploaded-documents'),'Uploaded files section removed');
 const batch=new DataTransfer();batch.items.add(new File(['first'],'first.pdf'));batch.items.add(new File(['retry'],'retry.pdf'));input.files=batch.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();window.regionalTest.failName='retry.pdf';
 await click('Upload files');assert(window.regionalTest.cleanups===1,'Failed metadata insert cleans up uploaded object');assert(window.regionalTest.records.length===2,'Only successful files recorded');
 window.regionalTest.failName=null;await click('Upload files');assert(window.regionalTest.records.length===3,'Retry uploads only remaining files');
 let zipped=null;const originalUrl=URL.createObjectURL;const originalClick=HTMLAnchorElement.prototype.click;
 URL.createObjectURL=blob=>{zipped=blob;return originalUrl(blob)};HTMLAnchorElement.prototype.click=function(){assert(this.download==='Lucky Nkuna-documents.zip','ZIP uses learner name')};
 await click('Download all (ZIP)');for(let attempt=0;attempt<50&&!zipped;attempt++)await tick();
 assert(zipped,'ZIP generated');const archive=await JSZip.loadAsync(await zipped.arrayBuffer());assert(Object.keys(archive.files).length===3,'ZIP contains all learner documents');
 URL.createObjectURL=originalUrl;HTMLAnchorElement.prototype.click=originalClick;
 const large=new File(['x'],'large.pdf');Object.defineProperty(large,'size',{value:51*1024*1024});const oversized=new DataTransfer();oversized.items.add(large);input.files=oversized.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();
 const previousUploads=window.regionalTest.uploads;await click('Upload files');assert(window.regionalTest.uploads===previousUploads,'Oversized files rejected before upload');

 const slot=document.querySelector('[aria-label="Upload checklist documents"]');const transferSlot=new DataTransfer();transferSlot.items.add(new File(['consent'],'consent.pdf',{type:'application/pdf'}));
 window.regionalTest.storageFailures=3;
 await click('Information Sharing Consent');slot.files=transferSlot.files;slot.dispatchEvent(new Event('change',{bubbles:true}));
 for(let i=0;i<60&&!document.body.textContent.includes('Retry remaining files');i++)await tick();
 assert(document.body.textContent.includes('Retry remaining files'),'Checklist keeps failed files for retry');
 window.regionalTest.loseSaveResponse=true;
 await click('Retry remaining files');
 for(let i=0;i<60&&!document.querySelector('[aria-label="Information Sharing Consent uploaded"]');i++)await tick();
 assert(window.regionalTest.records.filter(file=>file.storage_path.includes('/checklist-0/')).length===1,'Lost save response retries without duplicate records');
 assert(window.regionalTest.records.some(file=>file.storage_path.includes('/checklist-0/')),'Checklist upload linked to item in storage');assert(document.querySelector('[aria-label="Information Sharing Consent uploaded"] svg'),'Uploaded item shows checkmark');
 document.querySelector('[aria-label="View Information Sharing Consent"]').click();await tick();assert(document.querySelector('iframe[title="Preview consent.pdf"]'),'Checklist eye previews its file');await click('Close preview');
 document.querySelector('[aria-label="Clear Information Sharing Consent"]').click();await tick();await click('Clear files');assert(!window.regionalTest.records.some(file=>file.storage_path.includes('/checklist-0/')),'Clear removes only item files');assert(!document.querySelector('[aria-label="Information Sharing Consent not uploaded"] svg'),'Clearing removes checkmark');assert(window.regionalTest.records.length===3,'Other uploads preserved');
 await click('Close');assert(getComputedStyle(document.querySelector('.client-page-heading')).display==='none','Regional page heading stays removed on close');assert(getComputedStyle(document.querySelector('.client-tab-label')).display!=='none','Sidebar restored on close');await click('Regional groups');await click('Unemployed learners');
 assert(document.querySelectorAll('.mpact-learner-open').length===15,'Unemployed learners preserved');
 await click('Fina Nkuna');assert(document.querySelector('[aria-label="View Information Sharing Consent"]').disabled,'Other learner has no leaked document');
 assert(document.documentElement.scrollWidth<=innerWidth,'Layout fits viewport');
 root.render(null);await tick();window.regionalTest.canUpload=false;root.render(<MpactRegionalDocuments/>);await tick();await tick();
 await click('Unemployed learners');await click('Fina Nkuna');assert(!document.querySelector('.mpact-regional-upload'),'Ordinary clients have no upload control');assert(!document.querySelector('.mpact-delete-document'),'Ordinary clients have no delete control');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: regional hierarchy, learner uploads, draft publication, folder isolation, permissions and responsive layout';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
`},bundle:true,loader:{'.png':'dataurl'},jsx:'automatic',outfile:join(dir,'test.js'),define:{'import.meta.env':'{}'},plugins:[{name:'mock-regional',setup(builder){builder.onLoad({filter:/MpactRegionalDocuments\.tsx$/},args=>({loader:'tsx',contents:readFileSync(args.path,'utf8').replace("import { supabase } from '../lib/supabase';",mock)}));}}]});
writeFileSync(join(dir,'app.css'),['src/styles.css','src/pages/client-portal.css','src/pages/client-mpact.css','src/components/mpact-apple-workspace.css'].map(path=>readFileSync(path,'utf8')).join('\n'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="client-portal client-mpact client-tab-regional"><div class="client-page-heading">Evidence hub</div><aside class="client-preview-notice">Provider preview</aside><nav class="client-side-tabs"><button><svg class="client-tab-icon"></svg><span class="client-tab-label">Regional learner documents</span></button></nav><div class="client-main-panels" id="fixture"></div></main><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:900});await runBrowserTest(dir,{width:390,height:844});
