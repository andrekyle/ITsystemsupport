import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'register-metadata-'));
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ClientRegisterMetadata} from './src/components/ClientRegisterMetadata';
window.registerTest={doc:{id:'register-id',title:'Attendance Registers - ATLANTIS REGISTER.pdf',category:'Registers',filename:'ATLANTIS REGISTER.pdf',storage_path:'mpact/regional/registers/file.pdf',published:true,file_size:100,created_at:'2026-12-28T00:00:00Z'},updates:[],fail:''};
const root=createRoot(document.getElementById('fixture'));
const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
const assert=(ok,message)=>{if(!ok)throw Error(message)};
function App({canEdit=true,category='Registers'}){const [doc,setDoc]=useState({...window.registerTest.doc,category});return <main className="client-portal client-mpact client-tab-documents"><section className="client-evidence-panel client-panel"><ul className="client-documents"><li><div><strong id="register-title">{doc.title}</strong><ClientRegisterMetadata document={doc} tenantId="mpact" canEdit={canEdit} onSaved={setDoc}/></div></li></ul></section></main>}
async function click(text){const button=[...document.querySelectorAll('button')].find(b=>b.textContent===text);assert(button,'Missing '+text);assert(!button.disabled,'Disabled '+text);button.click();await tick();}
async function fill(type,text){if(type==='date'){document.querySelector('.app-date-trigger').click();await tick();if(!text){await click('Clear date');return;}const [year,month,day]=text.split('-').map(Number);for(const [label,value] of [['Calendar year',year],['Calendar month',month-1]]){const control=document.querySelector('[role=combobox][aria-label="'+label+'"]');control.click();await tick();const options=[...document.querySelectorAll('[role=listbox] [role=option]')];const option=options.find(item=>item.textContent.trim()===(label==='Calendar year'?String(value):new Date(2026,value,1).toLocaleDateString('en-ZA',{month:'long'})));assert(option,'Calendar option exists');option.click();await tick();}document.querySelector('[data-day="'+text+'"]').click();await tick();return;}const input=document.querySelector('input[type='+type+']');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));await tick();}
async function run(){
 root.render(<App/>);await tick();await click('Edit register');
 assert(document.activeElement.type==='text','Name receives focus');
 document.querySelector('.app-date-trigger').click();await tick();
 assert(document.querySelector('.app-date-calendar').open,'App calendar opens');
 assert(document.querySelector('.app-date-calendar').contains(document.activeElement),'Calendar receives focus');
 const day=document.activeElement;day.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));await tick();assert(document.activeElement!==day,'Arrow keys move between dates');
 await click('Close');assert(document.activeElement.classList.contains('app-date-trigger'),'Closing restores trigger focus');
 await fill('text','Discard this name');await click('Cancel');
 assert(window.registerTest.updates.length===0,'Cancel writes nothing');
 await click('Edit register');assert(document.querySelector('input[type=text]').value===window.registerTest.doc.title,'Reopening restores saved name');
 await fill('text','   ');assert([...document.querySelectorAll('button')].find(b=>b.textContent==='Save details').disabled,'Blank names cannot save');
 await fill('text','Atlantis attendance');await fill('date','2026-12-15');
 window.registerTest.fail='Permission denied';await click('Save details');
 assert(document.querySelector('[role=alert]').textContent.includes('Permission denied'),'Save failure shown');
 assert(document.querySelector('input[type=text]').value==='Atlantis attendance','Failure preserves edit for retry');
 assert(document.querySelector('#register-title').textContent.includes('ATLANTIS'),'Failure keeps previous display name');
 window.registerTest.fail='Could not find the register_date column in schema cache';await click('Save details');
 assert(document.querySelector('[role=alert]').textContent.includes('migration'),'Missing migration has a helpful error');
 window.registerTest.fail='';await click('Save details');
 assert(document.querySelector('#register-title').textContent==='Atlantis attendance','Saved display name updates');
 assert(document.querySelector('time').dateTime==='2026-12-15','Attendance date displayed');
 assert(document.querySelector('[role=status]').textContent.includes('saved'),'Save confirmed');
 assert(window.registerTest.doc.filename==='ATLANTIS REGISTER.pdf'&&window.registerTest.doc.storage_path.endsWith('/file.pdf'),'Original file and storage path preserved');
 const saved=window.registerTest.updates[0];assert(saved.filters.tenant_id==='mpact'&&saved.filters.id==='register-id'&&saved.filters.category==='Registers','Update scoped to tenant, register and ID');
 root.render(<App key="reload"/>);await tick();assert(document.querySelector('time').dateTime==='2026-12-15','Saved date survives a fresh render');
 await click('Edit register');await fill('date','');await click('Save details');assert(window.registerTest.doc.register_date===null&&!document.querySelector('time'),'Date can be cleared');
 window.registerTest.doc.register_date='2026-12-15';root.render(<App key="readonly" canEdit={false}/>);await tick();
 assert(document.querySelector('time')&&!document.querySelector('button'),'Readers see date without edit controls');
 assert(document.documentElement.scrollWidth<=innerWidth,'Register details fit viewport');
 root.render(<App key="evidence" category="Evidence"/>);await tick();assert(!document.querySelector('.client-register-metadata'),'Other categories have no register editor');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: register rename/date save, tenant scoping, cancellation, failure recovery, date clearing and reader permissions.';
}
run().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent='FAIL: '+error.message;});
` }, bundle: true, format: 'iife', outfile: join(dir, 'test.js'), jsx: 'automatic', logLevel: 'silent', plugins: [{ name: 'register-db', setup(build) {
  build.onLoad({ filter: /[/\\]lib[/\\]supabase\.ts$/ }, () => ({ loader: 'ts', contents: `export const supabase={from:table=>({update:changes=>{const filters={};const q={eq:(key,value)=>{filters[key]=value;return q},select:()=>q,single:async()=>{const state=window.registerTest;if(state.fail)return {error:{message:state.fail}};state.updates.push({changes,filters});Object.assign(state.doc,changes);return {data:{...state.doc}}}};return q}})};` }));
} }] });
writeFileSync(join(dir, 'app.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/pages/client-mpact.css', 'src/pages/client-documents.css', 'src/components/mpact-apple-workspace.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
