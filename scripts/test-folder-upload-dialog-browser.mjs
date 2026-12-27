import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'folder-upload-dialog-'));
const entry=`
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FolderUploadDialog} from './src/components/FolderUploadDialog';
window.confirm=window.alert=window.prompt=()=>{throw Error('Browser dialog invoked')};
window.uploads=[];window.stripRoot=true;window.limit=Infinity;
function App(){const[open,setOpen]=useState(false);return <><button id="opener" onClick={()=>setOpen(true)}>Open folder upload</button>{open&&<FolderUploadDialog confirmLabel="Use selected files" dropOnly={window.dropOnly} multipleFolders={window.multipleFolders} stripRoot={window.stripRoot} maxBytes={window.limit} onCancel={()=>setOpen(false)} onConfirm={(files,name)=>{window.uploads.push({files,name});setOpen(false)}}/>}</>}
createRoot(document.getElementById('root')).render(<App/>);
const tick=()=>new Promise(r=>setTimeout(r,25));
const assert=(value,message)=>{if(!value)throw Error(message)};
const until=async check=>{for(let i=0;i<150;i++){if(check())return;await tick()}throw Error('Timed out')};
const click=text=>{const button=[...document.querySelectorAll('button')].find(button=>button.textContent===text);assert(button,'Missing '+text);button.click()};
const entry=file=>({isFile:true,isDirectory:false,name:file.name,file:success=>success(file)});
const folder=(name,children)=>({isFile:false,isDirectory:true,name,createReader(){let index=0;return{readEntries(success){const batch=children.slice(index,index+100);index+=100;success(batch)}}}});
const dropped=folder('Qualification pack',[entry(new File(['guide'],'Root.pdf')),folder('Sub',Array.from({length:114},(_,i)=>entry(new File(['document'],'Guide-'+i+'.pdf'))))]);
async function drop(value){const event=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(event,'dataTransfer',{value:{items:(Array.isArray(value)?value:[value]).map(item=>({webkitGetAsEntry:()=>item})),files:[]}});document.querySelector('[aria-label="Drop folder here"]').dispatchEvent(event);await until(()=>document.querySelector('[aria-label="Review folder files"]'))}
(async()=>{try{
 await until(()=>document.getElementById('opener'));document.getElementById('opener').focus();click('Open folder upload');await tick();
 assert(document.activeElement.textContent==='Choose folder','Focus moves into app dialog');assert(document.querySelector('[webkitdirectory]'),'Picker selects folders');
 const cancel=[...document.querySelectorAll('button')].find(button=>button.textContent==='Cancel');cancel.focus();cancel.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));assert(document.activeElement.textContent==='Choose folder','Tab remains inside the dialog');
 await drop(dropped);assert(document.body.textContent.includes('115 files'),'All 115 files are reviewed');assert(window.uploads.length===0,'No upload before app confirmation');
 const bounds=document.querySelector('[role=dialog]').getBoundingClientRect();assert(bounds.top>=0&&bounds.bottom<=innerHeight,'Entire dialog stays inside viewport');
 const actions=document.querySelector('.modal-actions').getBoundingClientRect();assert(actions.top>=0&&actions.bottom<=innerHeight,'Upload actions remain visible');
 const preview=document.querySelector('[aria-label="Selected file preview"]');assert(preview.clientHeight<=181&&preview.scrollHeight>preview.clientHeight,'File preview is compact and scrollable');
 assert(document.querySelector('.folder-upload-filename').textContent==='Root.pdf','File names do not repeat root folder');
 click('Cancel');await tick();assert(!document.querySelector('[role=dialog]'),'Cancel closes dialog');assert(document.activeElement.id==='opener','Focus returns to opener');assert(window.uploads.length===0,'Cancel uploads nothing');
 click('Open folder upload');await tick();await drop(dropped);click('Use selected files (115)');await tick();
 assert(window.uploads[0].name==='Qualification pack','Pack name retained');assert(window.uploads[0].files.length===115,'Every file confirmed');assert(window.uploads[0].files[0].relativePath==='Root.pdf','Pack root stripped once');assert(window.uploads[0].files[1].relativePath==='Sub/Guide-0.pdf','Nested paths retained');
 window.stripRoot=false;click('Open folder upload');await tick();
 const input=document.querySelector('[aria-label="Choose folder contents"]');const transfer=new DataTransfer();
 for(const name of ['One.pdf','Sub/Two.pdf']){const file=new File(['document'],name.split('/').pop());Object.defineProperty(file,'webkitRelativePath',{value:'My folder/'+name});transfer.items.add(file)}
 input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();
 assert(!document.querySelector('label'),'Folder picker needs no manual folder name');click('Use selected files (2)');await tick();
 assert(window.uploads[1].name==='My folder','Picked folder name retained');assert(window.uploads[1].files[1].relativePath==='My folder/Sub/Two.pdf','Folder picker preserves subfolders');
 window.limit=1;click('Open folder upload');await tick();await drop(dropped);assert(document.querySelector('[role=alert]'),'Oversize selection explained in app');assert([...document.querySelectorAll('button')].find(button=>button.textContent==='Use selected files (115)').disabled,'Oversize uploads blocked');
 assert(document.documentElement.scrollWidth<=innerWidth,'Dialog fits viewport');click('Cancel');await tick();
 window.limit=Infinity;click('Open folder upload');await tick();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await tick();assert(!document.querySelector('[role=dialog]'),'Escape dismisses app dialog');
 window.dropOnly=true;click('Open folder upload');await tick();assert(!document.querySelector('[webkitdirectory]'),'Drop-only mode has no browser directory input');assert(![...document.querySelectorAll('button')].some(button=>button.textContent==='Choose folder'),'Drop-only mode has no directory picker trigger');assert(document.activeElement.textContent==='Cancel','Drop-only mode focuses Cancel');await drop(dropped);assert(window.uploads.length===2,'Drop-only mode waits for app consent');click('Use selected files (115)');await tick();assert(window.uploads.length===3,'Drop-only app confirmation uploads');assert(window.uploads[2].files[1].relativePath==='Qualification pack/Sub/Guide-0.pdf','Drop-only preserves nested paths');
 window.multipleFolders=true;click('Open folder upload');await tick();await drop([folder('Learner A',[entry(new File(['a'],'ID.pdf'))]),folder('Learner B',[folder('Nested',[entry(new File(['b'],'ID.pdf'))])])]);await tick();assert(document.body.textContent.includes('2 folders selected'),'Multiple roots reviewed');await drop(folder('Learner C',[entry(new File(['c'],'CV.pdf'))]));await tick();assert(document.body.textContent.includes('3 folders selected'),'Later drop adds a folder');await drop(folder('Learner C',[entry(new File(['c'],'CV.pdf'))]));await tick();assert(document.body.textContent.includes('3 files'),'Repeated drop deduplicates paths');[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Remove folder Learner C').click();await tick();assert(document.body.textContent.includes('2 folders selected'),'Can remove one pending folder');click('Use selected files (2)');await tick();assert(window.uploads[3].files[0].relativePath==='Learner A/ID.pdf','First root preserved');assert(window.uploads[3].files[1].relativePath==='Learner B/Nested/ID.pdf','Second root and nested path preserved');assert(!window.uploads[3].name,'Multiple roots have no misleading single name');
 window.dropOnly=false;let picks=0;window.showDirectoryPicker=async()=>{picks++;return {kind:'directory',name:'Picked '+picks,async *values(){yield {kind:'file',name:'ID.pdf',getFile:async()=>new File(['id'],'ID.pdf')}}}};click('Open folder upload');await tick();click('Choose folder');await tick();await tick();assert(document.body.textContent.includes('Picked 1'),'Browse button reads folder');click('Add another folder');await tick();await tick();assert(document.body.textContent.includes('2 folders selected'),'Browse adds another folder');window.showDirectoryPicker=async()=>{throw Object.assign(new Error('Cancelled'),{name:'AbortError'})};click('Add another folder');await tick();assert(!document.querySelector('[role=alert]'),'Cancelled picker shows no error');assert(document.body.textContent.includes('2 folders selected'),'Cancelled picker keeps selection');click('Use selected files (2)');await tick();assert(window.uploads[4].files[0].relativePath==='Picked 1/ID.pdf','Browse preserves first folder');assert(window.uploads[4].files[1].relativePath==='Picked 2/ID.pdf','Browse preserves second folder');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: 115-file folder review, explicit upload/cancel, nested paths, folder selection, limits, focus, keyboard and no browser confirmation.';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
await build({stdin:{contents:entry,resolveDir:resolve('.'),sourcefile:'folder-upload-dialog-test.tsx',loader:'tsx'},bundle:true,outfile:join(dir,'test.js'),jsx:'automatic'});
writeFileSync(join(dir,'app.css'),readFileSync('src/styles.css','utf8'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1200,height:900});
await runBrowserTest(dir,{width:390,height:844});
await runBrowserTest(dir,{width:698,height:600});
