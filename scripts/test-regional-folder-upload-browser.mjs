import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'regional-folder-upload-'));
const mock = `
const savedFolders = [...MPACT_REGIONAL_FOLDERS.map(item => ({...item})), {id:'orphan-import',parent:'deleted-parent',name:'Recovered upload',path:'Deleted/Recovered upload',kind:'folder'}];
savedFolders.push({id:'uploaded-group',parent:'',name:'Employed Learners_Mpact Operations',path:'Uploaded',kind:'folder'},{id:'uploaded-atlantis',parent:'uploaded-group',name:'Atlantis',path:'Uploaded/Atlantis',kind:'folder'});
const records = []; const paths = [];
window.folderTest = {savedFolders, records, paths, canUpload:true, failName:'B.pdf'};
const save = (rows, record) => { const i=rows.findIndex(r=>r.id===record.id); if(i<0)rows.push({...record});else rows[i]={...record};return {...record}; };
const supabase = {
  rpc:async()=>({data:window.folderTest.canUpload}),
  from:table=> table==='mpact_regional_folders' ? {
    select:()=>{const q={order:()=>q,range:async(start,end)=>{if(window.folderTest.folderReadDelay)await new Promise(r=>setTimeout(r,window.folderTest.folderReadDelay));return {data:savedFolders.slice(start,end+1)}}};return q;},
    insert:entry=>({select:()=>({single:async()=>({data:save(savedFolders,entry)})})}),
    upsert:async entry=>({data:save(savedFolders,entry)})
  } : {
    select:()=>{const q={eq:()=>q,like:()=>q,order:()=>q,range:async(start,end)=>({data:records.slice(start,end+1).map(r=>({...r,created_at:r.created_at||new Date(0).toISOString()}))})};return q;},
    upsert:entry=>({select:()=>({single:async()=> {return entry.filename===window.folderTest.failName ? {error:{message:'Simulated interruption'}} : {data:save(records,entry)};}})})
  },
  storage:{from:()=>({upload:async path=>{paths.push(path);return {}},remove:async()=>({}),download:async()=>({data:new Blob(['pdf'],{type:'application/pdf'})})})}
};`;
await build({
  stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
    import {createRoot} from 'react-dom/client';
    import {MpactRegionalDocuments} from './src/components/MpactRegionalDocuments';
    const root=createRoot(document.getElementById('fixture'));
    const tick=()=>new Promise(r=>setTimeout(r,80));
    const assert=(condition,message)=>{if(!condition)throw Error(message)};
    async function click(text){ const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);assert(b,'Missing '+text);const menu=b.closest('details');if(menu&&!menu.open){menu.querySelector('summary').click();await tick();}assert(!b.disabled,'Disabled '+text);b.click();await tick(); }
    function value(input,text){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));}
    async function test(){
      root.render(<MpactRegionalDocuments/>);await tick();await tick();assert(document.body.textContent.includes('Recovered upload'),'Uploads with a missing parent remain visible at the root');
      window.folderTest.folderReadDelay=250;await click('Refresh');assert(document.body.textContent.includes('Recovered upload'),'Refresh keeps existing folders visible while loading');await tick();await tick();await tick();window.folderTest.folderReadDelay=0;await click('Employed Learners_Mpact Operations');assert(document.querySelector('[data-map-group]')?.getAttribute('data-map-group')==='uploaded-group','Uploaded group opens its map');await click('Folder view');assert(!document.querySelector('[data-map-group]'),'Can switch to folder list');await click('Map view');assert(document.querySelector('[data-map-group]'),'Can return to map');await click('Regional groups');await click('New region');value(document.querySelector('#mpact-new-folder'),'Test Region');await tick();await click('Create region');
      assert(window.folderTest.savedFolders.some(f=>f.name==='Test Region'&&f.kind==='region'),'Region persisted');
      await click('Test Region');assert(!document.querySelector('dialog[open]'),'Empty region opens as a container');
      await click('New folder');value(document.querySelector('#mpact-new-folder'),'Manual folder');await tick();await click('Create folder');
      await click('Manual folder');assert(document.querySelector('dialog[open]'),'Empty folder opens documents');await click('Close');
      const files=['Pack/Root.pdf','Pack/Sub/A.pdf','Pack/Sub/B.pdf'].map(path=>{const file=new File(['test'],path.split('/').pop(),{type:'application/pdf'});Object.defineProperty(file,'webkitRelativePath',{value:path});return file});
      await click('Upload folder');const input=document.querySelector('[aria-label="Choose folder contents"]');assert(input,'Folder review has a browse fallback');
      const data=new DataTransfer();files.forEach(file=>data.items.add(file));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();assert(window.folderTest.records.length===0,'No upload before app confirmation');await click('Upload files (3)');await tick();await tick();
      assert(window.folderTest.records.length===2,'Successful files remain saved after interruption');
      assert(document.body.textContent.includes('1 files remaining'),'Failed file remains queued');
      const region=window.folderTest.savedFolders.find(f=>f.name==='Test Region');
      const pack=window.folderTest.savedFolders.find(f=>f.name==='Pack');
      const sub=window.folderTest.savedFolders.find(f=>f.name==='Sub');
      assert(pack.parent===region.id&&sub.parent===pack.id,'Imported hierarchy preserved');
      window.folderTest.failName=null;await click('Retry folder upload');await tick();
      assert(window.folderTest.records.length===3,'Retry completes without duplicate records');
      const retryPaths=window.folderTest.paths.filter(p=>p.endsWith('/B.pdf'));assert(new Set(retryPaths).size===1,'Retry reuses stable storage path');
      await click('Pack');await click('Documents');assert(document.querySelector('.mpact-document-sidebar').textContent.includes('Root.pdf'),'Files in parent folders accessible');await click('Close');
      await click('Sub');assert(document.querySelector('.mpact-document-sidebar').textContent.includes('A.pdf'),'Nested files visible');
      assert(document.documentElement.scrollWidth<=innerWidth,'Responsive layout fits viewport');
      root.render(null);await tick();window.folderTest.canUpload=false;root.render(<MpactRegionalDocuments/>);await tick();await tick();
      assert(!document.querySelector('.mpact-folder-management'),'Readers cannot manage folders');
      await click('Test Region');await click('Pack');await click('Documents');assert(document.querySelector('.mpact-document-sidebar').textContent.includes('Root.pdf'),'Reader sees parent-folder files after reload');
      await click('Close');await click('Regional groups');await click('Employed learners');await click('Browse Brakpan');await click('Trainees Data');
      const location=document.querySelector('.mpact-learner-location');assert(location?.textContent==='Brakpan','Learner location resolves through folder hierarchy');
      assert(getComputedStyle(location).textDecorationLine==='none','Location is not underlined');location.click();await tick();await tick();
      assert(document.querySelector('[data-map-operation]')?.getAttribute('data-map-operation')===window.folderTest.savedFolders.find(f=>f.name==='Brakpan').id,'Location returns to map with operation selected');
      document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: region creation, folder creation, hierarchy upload, interruption retry, reload, reader access and responsive layout';
    }
    test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
  ` }, bundle:true, jsx:'automatic', outfile:join(dir,'test.js'), define:{'import.meta.env':'{}'},
  plugins:[{name:'mock',setup(b){
    b.onLoad({filter:/MpactRegionalDocuments\.tsx$/},args=>({loader:'tsx',contents:readFileSync(args.path,'utf8').replace("import { supabase } from '../lib/supabase';",mock)}));
    b.onLoad({filter:/scanInductionDocument\.ts$/},()=>({loader:'ts',contents:"export async function scanInductionDocument(){return {index:-1}}"}));
    b.onLoad({filter:/RegionalOperationsMap\.tsx$/},()=>({loader:'tsx',contents:"export default function Map({initialOperationId,folders,onOpen,groupId}){return <div data-map-group={groupId} data-map-operation={initialOperationId}><button onClick={()=>onOpen(folders.find(f=>f.name==='Brakpan').id)}>Browse Brakpan</button></div>}"}));
  }}]
});
writeFileSync(join(dir,'app.css'),['src/styles.css','src/pages/client-portal.css','src/pages/client-mpact.css','src/components/mpact-apple-workspace.css'].map(p=>readFileSync(p,'utf8')).join('\n'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="client-portal client-mpact client-tab-regional"><div id="fixture"></div></main><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:900});
await runBrowserTest(dir,{width:390,height:844});
