import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'regional-move-'));
const mock = `
const folders = [
 {id:'a',parent:'',name:'Region A',path:'Region A',kind:'region'},
 {id:'b',parent:'',name:'Region B',path:'Region B',kind:'region'},
 {id:'learner',parent:'a',name:'Test Learner',path:'Region A/Test Learner',kind:'folder'}
];
const docs = [{id:'file',filename:'Affidavit.pdf',title:'Affidavit',storage_path:'mpact/regional/learner/checklist-3/old/Affidavit.pdf',created_at:new Date().toISOString()}];
const state = window.moveTest = {folders,docs,copies:[],removed:[],moves:[],canManage:true,fail:false};
const supabase = {
 rpc:async(name,args)=>{
   if(name==='can_manage_mpact_documents')return {data:state.canManage};
   if(state.fail || (state.failCommit && args.file_moves.length))return {error:{message:'Simulated move failure'}};
   if(name==='move_mpact_regional_items_to_location'){
     if(args.check_only)return {data:null};
     const p=folders.find(f=>f.id===args.parent_id);const loc=args.location;
     folders.push({id:args.destination_id,parent:p.id,name:loc.name,path:p.path+'/'+loc.name,kind:'region',latitude:loc.lat,longitude:loc.lng,province:loc.province,location_label:loc.label});
   }
   if(args.folder_ids.length||args.file_moves.length)state.moves.push(args);
   for(const id of args.folder_ids){const f=folders.find(f=>f.id===id);f.parent=args.destination_id;f.path=folders.find(f=>f.id===args.destination_id).path+'/'+f.name;}
   for(const move of args.file_moves)docs.find(d=>d.id===move.id).storage_path=move.to_path;
   return {data:null};
 },
 from:table=>({update:changes=>{let id;const q={eq:(key,value)=>{if(key==='id')id=value;return q},select:()=>q,single:async()=>{if(state.fail)return {error:{message:'Simulated publish failure'}};const doc=docs.find(d=>d.id===id);Object.assign(doc,changes);return {data:{...doc}}}};return q},select:()=>{const q={eq:()=>q,like:()=>q,order:()=>q,range:async()=>({data:(table==='mpact_regional_folders'?folders:docs).map(row=>({...row}))})};return q}}),
 storage:{from:()=>({copy:async(from,to)=>{state.copies.push([from,to]);return {}},remove:async paths=>{state.removed.push(...paths);return {}}})}
};`;
await build({stdin:{resolveDir:resolve('.'),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import {MpactRegionalDocuments} from './src/components/MpactRegionalDocuments';
 const root=createRoot(document.getElementById('fixture'));
 const tick=()=>new Promise(r=>setTimeout(r,100));
 const assert=(ok,message)=>{if(!ok)throw Error(message)};
 async function click(text){const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);assert(b,'Missing '+text);assert(!b.disabled,'Disabled '+text);b.click();await tick();}
 async function typeLocation(text){const input=document.querySelector('#mpact-move-destination');input.focus();input.click();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));await tick();}
 async function destination(id){await typeLocation(window.moveTest.folders.find(f=>f.id===id).name);const option=document.querySelector('.mpact-move-form [role=option][data-value="'+id+'"]');assert(option,'Matching location option');option.click();await tick();}
 async function run(){
  // Use the checklist expansion to reach its individual file action.
  root.render(<MpactRegionalDocuments onDocumentPublished={doc=>{window.moveTest.published=doc}}/>);await tick();await tick();
  await click('Region A');await click('Test Learner');await click('Move learner to region');
  assert(document.activeElement.id==='mpact-move-destination','Destination receives keyboard focus');
  assert(!document.querySelector('.mpact-move-form select'),'Location uses app UI, not a native dropdown');
  assert(!document.querySelector('.mpact-move-form [role=option][data-value="learner"]'),'Self excluded');
  await typeLocation('Sandton');await new Promise(resolve=>setTimeout(resolve,1500));
  assert(window.moveTest.searchQuery==='Sandton','Unsaved location searches the map after typing pauses');
  assert(document.querySelectorAll('.mpact-location-results input').length===2,'Automatic map lookup presents selectable places');
  await typeLocation('no-such-location');assert(document.querySelector('.searchable-select-empty'),'No-match feedback');
  assert([...document.querySelectorAll('button')].find(b=>b.textContent==='Move here').disabled,'Typed text alone cannot move files');
  await typeLocation('region b');assert(document.querySelectorAll('.mpact-move-form [role=option][data-value]').length===1,'Typing filters by location');
  document.querySelector('#mpact-move-destination').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();
  assert(document.querySelector('#mpact-move-destination').value==='Region B','Keyboard selects typed location');
  await destination('b');await click('Move here');await tick();
  assert(window.moveTest.folders.find(f=>f.id==='learner').parent==='b','Learner moved');
  assert(window.moveTest.copies.length===0,'Whole learner does not copy storage');
  assert(window.moveTest.docs[0].storage_path.includes('/learner/'),'Learner file remains linked');
  await click('1 file');
  window.moveTest.fail=true;await click('Publish to Registers');
  assert(!window.moveTest.published,'Failed publication does not update portal');
  window.moveTest.fail=false;await click('Publish to Registers');
  assert(window.moveTest.published.category==='Registers'&&window.moveTest.published.published,'Register published and portal updated');
  assert(document.querySelector('.mpact-file-published')?.textContent.includes('Published in Registers'),'Publication is a status label');
  assert(document.querySelector('.mpact-assignment-name').getBoundingClientRect().width>100,'Filename retains readable space');
  const fileRow=document.querySelector('.mpact-assignment-file');assert(fileRow.scrollWidth<=fileRow.clientWidth+1,'Document actions fit their row');
  assert(document.querySelector('.mpact-assignment-identity input[type=checkbox]'),'Selection sits beside the filename');
  assert([...document.querySelectorAll('.mpact-folder-menu-panel button')].some(button=>button.textContent==='Move learner to region'),'Folder move is available in the folder menu');
  assert(document.body.textContent.includes('Evidence and reports → Registers'),'Register destination confirmed');
  document.querySelector('[aria-label^="Assign location for"]').click();await tick();await destination('a');
  window.moveTest.fail=true;await click('Move here');
  assert(document.querySelector('.mpact-move-form [role=alert]').textContent.includes('Simulated'),'Failure shown inside form');
  assert(document.querySelector('#mpact-move-destination').value==='Region A','Destination retained on failure');
  assert(window.moveTest.removed.length===0,'Failure preserves originals');
  window.moveTest.fail=false;window.moveTest.failCommit=true;await click('Move here');
  assert(window.moveTest.copies.length===1 && window.moveTest.removed.length===0,'Failed commit after copy preserves originals');
  window.moveTest.failCommit=false;await click('Move here');await tick();
  assert(window.moveTest.docs[0].storage_path.startsWith('mpact/regional/a/checklist-3/'),'File moved with checklist assignment');
  assert(window.moveTest.removed[0]==='mpact/regional/learner/checklist-3/old/Affidavit.pdf','Old file removed after commit');
  await click('Close');await click('Regional groups');await click('Region A');await click('Documents');
  assert(document.querySelector('.mpact-document-sidebar').textContent.includes('Affidavit.pdf'),'Assigned file visible directly in region');
  await click('Close');await click('Regional groups');await click('Region B');
  assert(document.querySelector('.mpact-learner-table').textContent.includes('Region B'),'Learner location reflects custom region');
  await click('Regional groups');
  document.querySelector('[aria-label="Select folder Region B"]').click();await tick();await click('Move selected to region');
  assert(!document.querySelector('.mpact-move-form [role=option][data-value="learner"]'),'Descendants excluded for bulk folder move');
  await typeLocation('Lansdowne');
  assert([...document.querySelectorAll('.mpact-move-form [role=option]')].some(o=>o.textContent.includes('Find “Lansdowne” on map')),'New location lookup offered inside the dropdown');
  document.querySelector('#mpact-move-destination').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();await tick();
  assert(window.moveTest.searchQuery==='Lansdowne','Enter searches the typed location');
  assert(document.querySelectorAll('.mpact-location-results input').length===2,'Ambiguous places require choosing a result');
  const radioBounds=document.querySelector('.mpact-location-results input').getBoundingClientRect();
  const locationTextBounds=document.querySelector('.mpact-location-results label > span').getBoundingClientRect();
  assert(radioBounds.width<=20&&radioBounds.height<=20,'Location radio stays compact despite portal input styles');
  assert(locationTextBounds.width>100&&locationTextBounds.height<100,'Location text has room to wrap naturally');
  document.querySelector('.mpact-location-results input').click();await tick();
  assert(document.querySelector('[aria-label="Map location preview"]'),'Chosen location has a map preview');
  document.querySelector('#mpact-location-group').click();await tick();
  const groupPanel=document.querySelector('#mpact-location-group').parentElement.querySelector('[role=listbox]');
  assert(getComputedStyle(groupPanel).position==='absolute','Group dropdown floats above the next field');
  assert(groupPanel.getBoundingClientRect().height>=34,'Group options have a readable popup height');
  [...document.querySelectorAll('[role=option]')].find(o=>o.textContent.trim()==='Region A').click();await tick();
  await click('Create region and move here');await tick();
  const created=window.moveTest.folders.find(f=>f.name==='Lansdowne');
  assert(created?.latitude===-33.9963409&&created?.longitude===18.5068931,'Selected Lansdowne coordinates are persisted');
  assert(window.moveTest.folders.find(f=>f.id==='b').parent===created.id,'Existing folder assigned to newly created region');
  assert(document.body.textContent.includes('Created the region on the map'),'Creation and move confirmed');
  assert(document.documentElement.scrollWidth<=innerWidth,'Layout fits viewport');
  root.render(null);await tick();window.moveTest.canManage=false;root.render(<MpactRegionalDocuments/>);await tick();await tick();
  assert(!document.querySelector('.mpact-folder-management'),'Read-only user has no move controls');
  document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: learner move, individual file move, destination focus, failure recovery, checklist visibility, bulk selection, permissions and responsive layout.';
 }
 run().catch(e=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(e.stack||e)});
`},bundle:true,jsx:'automatic',outfile:join(dir,'test.js'),define:{'import.meta.env':'{}'},plugins:[{name:'mock',setup(b){
 b.onLoad({filter:/MpactRegionalDocuments\.tsx$/},args=>({loader:'tsx',contents:readFileSync(args.path,'utf8').replace("import { supabase } from '../lib/supabase';",mock)}));
 b.onLoad({filter:/scanInductionDocument\.ts$/},()=>({loader:'ts',contents:'export async function scanInductionDocument(){return {index:-1}}'}));
 b.onLoad({filter:/RegionalOperationsMap\.tsx$/},()=>({loader:'tsx',contents:'export default function Map(){return null}'}));
 b.onLoad({filter:/RegionalLocationPreview\.tsx$/},()=>({loader:'tsx',contents:'export default function Preview(){return <div aria-label="Map location preview"/>}'}));
 b.onLoad({filter:/regionalLocationSearch\.ts$/},()=>({loader:'ts',contents:'export async function searchRegionalLocations(query){window.moveTest.searchQuery=query;return [{name:"Lansdowne",label:"Lansdowne, Cape Town, Western Cape, South Africa",province:"Western Cape",lat:-33.9963409,lng:18.5068931},{name:"Lansdowne",label:"Lansdowne station, Cape Town, Western Cape, South Africa",province:"Western Cape",lat:-33.9868567,lng:18.5036391}]}'}));
}}]});
writeFileSync(join(dir,'app.css'),['src/styles.css','src/pages/client-portal.css','src/pages/client-mpact.css','src/components/mpact-apple-workspace.css'].map(p=>readFileSync(p,'utf8')).join('\n'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="client-portal client-mpact client-tab-regional"><div id="fixture"></div></main><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:900});
await runBrowserTest(dir,{width:390,height:844});
