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
function App(){const[open,setOpen]=useState(false);return <><button id="opener" onClick={()=>setOpen(true)}>Open folder upload</button>{open&&<FolderUploadDialog confirmLabel="Use selected files" stripRoot={window.stripRoot} maxBytes={window.limit} onCancel={()=>setOpen(false)} onConfirm={(files,name)=>{window.uploads.push({files,name});setOpen(false)}}/>}</>}
createRoot(document.getElementById('root')).render(<App/>);
const tick=()=>new Promise(r=>setTimeout(r,25));
const assert=(value,message)=>{if(!value)throw Error(message)};
const until=async check=>{for(let i=0;i<150;i++){if(check())return;await tick()}throw Error('Timed out')};
const click=text=>{const button=[...document.querySelectorAll('button')].find(button=>button.textContent===text);assert(button,'Missing '+text);button.click()};
const entry=file=>({isFile:true,isDirectory:false,name:file.name,file:success=>success(file)});
const folder=(name,children)=>({isFile:false,isDirectory:true,name,createReader(){let index=0;return{readEntries(success){const batch=children.slice(index,index+100);index+=100;success(batch)}}}});
const dropped=folder('Qualification pack',[entry(new File(['guide'],'Root.pdf')),folder('Sub',Array.from({length:114},(_,i)=>entry(new File(['document'],'Guide-'+i+'.pdf'))))]);
async function drop(value){const event=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(event,'dataTransfer',{value:{items:[{webkitGetAsEntry:()=>value}],files:[]}});document.querySelector('[aria-label="Drop folder here"]').dispatchEvent(event);await until(()=>document.querySelector('[aria-label="Review folder files"]'))}
(async()=>{try{
 await until(()=>document.getElementById('opener'));document.getElementById('opener').focus();click('Open folder upload');await tick();
 assert(document.activeElement.textContent==='Choose files','Focus moves into app dialog');assert(!document.querySelector('[webkitdirectory]'),'No browser folder-upload control');
 const cancel=[...document.querySelectorAll('button')].find(button=>button.textContent==='Cancel');cancel.focus();cancel.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));assert(document.activeElement.textContent==='Choose files','Tab remains inside the dialog');
 await drop(dropped);assert(document.body.textContent.includes('115 files'),'All 115 files are reviewed');assert(window.uploads.length===0,'No upload before app confirmation');
 click('Cancel');await tick();assert(!document.querySelector('[role=dialog]'),'Cancel closes dialog');assert(document.activeElement.id==='opener','Focus returns to opener');assert(window.uploads.length===0,'Cancel uploads nothing');
 click('Open folder upload');await tick();await drop(dropped);click('Use selected files (115)');await tick();
 assert(window.uploads[0].name==='Qualification pack','Pack name retained');assert(window.uploads[0].files.length===115,'Every file confirmed');assert(window.uploads[0].files[0].relativePath==='Root.pdf','Pack root stripped once');assert(window.uploads[0].files[1].relativePath==='Sub/Guide-0.pdf','Nested paths retained');
 window.stripRoot=false;click('Open folder upload');await tick();
 const input=document.querySelector('[aria-label="Choose folder contents"]');const transfer=new DataTransfer();transfer.items.add(new File(['one'],'One.pdf'));transfer.items.add(new File(['two'],'Two.pdf'));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));await tick();
 const confirm=[...document.querySelectorAll('button')].find(button=>button.textContent==='Use selected files (2)');assert(confirm.disabled,'Loose files require a folder name');
 const name=[...document.querySelectorAll('label')].find(label=>label.textContent.includes('Folder name')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(name,'My folder');name.dispatchEvent(new Event('input',{bubbles:true}));await tick();confirm.click();await tick();
 assert(window.uploads[1].files[0].relativePath==='My folder/One.pdf','Individual files can be grouped inside app UI');
 window.limit=1;click('Open folder upload');await tick();await drop(dropped);assert(document.querySelector('[role=alert]'),'Oversize selection explained in app');assert([...document.querySelectorAll('button')].find(button=>button.textContent==='Use selected files (115)').disabled,'Oversize uploads blocked');
 assert(document.documentElement.scrollWidth<=innerWidth,'Dialog fits viewport');click('Cancel');await tick();
 window.limit=Infinity;click('Open folder upload');await tick();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await tick();assert(!document.querySelector('[role=dialog]'),'Escape dismisses app dialog');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: 115-file folder review, explicit upload/cancel, nested paths, named files, limits, focus, keyboard and no browser confirmation.';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
await build({stdin:{contents:entry,resolveDir:resolve('.'),sourcefile:'folder-upload-dialog-test.tsx',loader:'tsx'},bundle:true,outfile:join(dir,'test.js'),jsx:'automatic'});
writeFileSync(join(dir,'app.css'),readFileSync('src/styles.css','utf8'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1200,height:900});
await runBrowserTest(dir,{width:390,height:844});
