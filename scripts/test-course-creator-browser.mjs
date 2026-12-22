import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'course-creator-'));
const entry = `
import {createRoot} from 'react-dom/client';
import {CourseCreator} from './src/components/CourseCreator';
const tick=()=>new Promise(r=>setTimeout(r,25));
const until=async f=>{for(let i=0;i<150;i++){if(f())return;await tick()}throw Error('Timed out: '+document.body.textContent)};
const assert=(v,m)=>{if(!v)throw Error(m)};
function input(label,value){const el=[...document.querySelectorAll('label')].find(el=>el.querySelector('span')?.textContent===label).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}
function click(label){[...document.querySelectorAll('button')].find(el=>el.textContent===label).click()}
let calls=0;let covers=0;let fail=true;const originalFetch=window.fetch;
window.fetch=async(url,options)=>{
 if(String(url).startsWith('data:'))return originalFetch(url);
 if(url==='/api/unit-metadata'){const body=JSON.parse(options.body);assert(body.us,'No blank lookup IDs');await new Promise(r=>setTimeout(r,50));return Response.json({metadata:body.kind==='qualification'?{us:'12345',title:'Management',nqf:5,credits:10}:{us:'123',title:'Teamwork',nqf:5,credits:10}})}
 if(url==='/api/cover-image'){covers++;if(covers===2)return Response.json({error:'Cover service unavailable'},{status:502});return Response.json({image:'data:image/jpeg;base64,/9j/2Q=='})}
 assert(url==='/api/qualification-pack','Read selected pack rather than external SAQA metadata');calls++;
 assert(JSON.parse(options.body).packId==='pack-1','Selected existing pack sent');
 if(fail)return Response.json({error:'Try reading again'},{status:502});
 return Response.json({draft:{qualification:{title:'Management',saqaId:'',nqfLevel:null,credits:null,description:'Management qualification'},modules:[{name:'Team development',description:'Team skills',outcomes:['Lead teams'],units:[{us:'123',title:'Unit Standard 123',nqf:null,credits:null,description:'Work in teams',outcomes:['Support a team']}]}],issues:['Review module grouping']}});
};
(async()=>{try{
 localStorage.clear();
 let closed=false;createRoot(document.getElementById('root')).render(<CourseCreator onClose={()=>closed=true}/>);
 await until(()=>document.querySelector('.course-pack-field .nice-select-btn'));
 assert(!document.querySelector('input[type=file]'),'Select existing uploaded packs');
 const select=document.querySelector('.course-pack-field .nice-select-btn');
 const label=document.querySelector('.course-pack-field > label');
 assert(label.control===select,'Label is linked to the dropdown trigger');
 assert(select.getBoundingClientRect().top-label.getBoundingClientRect().bottom>=7,'Label and dropdown have clear spacing');
 assert(select.getBoundingClientRect().right<=document.querySelector('.modal-card').getBoundingClientRect().right,'Dropdown fits the dialog');
 select.click();await tick();
 const panel=document.querySelector('[role=listbox]');
 assert(panel.scrollHeight>panel.clientHeight,'Long pack list scrolls');
 panel.scrollTop=panel.scrollHeight;await tick();
 const last=panel.querySelector('[role=option]:last-child');
 assert(last.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom+1,'Last pack is reachable');
 const actions=document.querySelector('.modal-actions').getBoundingClientRect();
 assert(actions.bottom<=innerHeight&&actions.top>=0,'Dialog actions remain on screen');
 assert(panel.getBoundingClientRect().bottom<=actions.top,'Pack list does not cover the actions');
 last.click();await tick();assert(select.textContent.includes('Extra pack 29'),'Last pack can be selected');
 const choose=async value=>{select.click();await tick();assert(select.getAttribute('aria-expanded')==='true','Dropdown can reopen');document.querySelector('[role=option][data-idx="'+value+'"]').click();await tick();assert(select.getAttribute('aria-expanded')==='false','Picking an option closes the menu');assert(!document.querySelector('[role=listbox]'),'No stuck menu after selection');};
 await choose(0);assert(select.textContent.includes('Management pack'),'Selected pack displayed');
 assert(!document.querySelector('.course-pack-description'),'Do not repeat the selected name below the dropdown');
 await choose(1);assert(select.textContent.includes('Business Administration'),'Can change the selection');
 assert(document.querySelector('.course-pack-description')?.textContent==='Legacy administration training','Show a distinct description');
 const description=document.querySelector('.course-pack-description');
 assert(description.getBoundingClientRect().top-select.getBoundingClientRect().bottom>=7,'Description is spaced below the dropdown');
 select.click();await tick();select.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));await tick();select.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();
 assert(select.textContent.includes('Management pack')&&select.getAttribute('aria-expanded')==='false','Keyboard can select and close');
 select.click();await tick();select.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await tick();assert(select.getAttribute('aria-expanded')==='false','Escape closes the menu');
 label.click();await tick();assert(select.getAttribute('aria-expanded')==='true','Clicking label opens the dropdown');
 document.querySelector('.modal-title').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await tick();assert(select.getAttribute('aria-expanded')==='false','Clicking outside closes the menu');
 document.querySelector('.modal-overlay').click();window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));assert(!closed,'Explicit dismissal only');
 click('Read qualification pack');await until(()=>document.querySelector('[role=alert]'));assert(select.textContent.includes('Management pack'),'Read failure preserves pack selection');
 fail=false;click('Read qualification pack');await until(()=>document.querySelector('[role=progressbar]'));assert(document.querySelector('[role=progressbar]').getAttribute('aria-valuenow')!==null,'Percentage progress is visible');await until(()=>document.querySelector('[aria-label="Qualification pack review"]')&&!document.querySelector('[role=progressbar]'));
 assert(document.body.textContent.includes('Team development'),'Extracted modules shown');assert(document.body.textContent.includes('123: Teamwork'),'Unit mapped to module');assert(document.body.textContent.includes('Review module grouping'),'Review warnings shown');assert(!localStorage.length,'Review does not save');
 assert(!document.querySelector('[role=alert]'),'Missing qualification ID reaches review without lookup error');assert(document.body.textContent.includes('Folder tiles do not need codes'),'Missing ID guidance explains folder codes');click('Create course and tiles');await until(()=>document.querySelector('[role=alert]'));assert(document.querySelector('[role=alert]').textContent.includes('numeric SAQA ID'),'Save identifies missing qualification ID');assert(covers===0,'Missing ID does not start cover generation');input('SAQA ID','12345');input('Module 1: name','Reviewed module');await tick();click('Create course and tiles');await until(()=>[...document.querySelectorAll('button')].some(button=>button.textContent==='Retry save'));assert(!window.savedCourse,'No save on partial cover failure');click('Retry save');await until(()=>window.savedCourse);
 assert(window.savedCourse.modules[0].name==='Reviewed module','Review edits saved');assert(window.savedCourse.sourcePack.id==='pack-1','Source pack preserved');assert(window.savedCourse.modules[0].units[0].imageIncludesText,'Unit artwork saved');assert(covers===3,'Retry keeps completed cover');assert(calls===2,'Save does not re-read pack');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: dropdown spacing, selection, reopening, keyboard/outside dismissal, extraction review, correction, images, retry and source tracking.';
}catch(e){document.body.dataset.result='failed';document.getElementById('result').textContent=e.stack}})();`;

const mocks = {
  'src/store.ts': 'export function useOnboardingPacks(){return{packs:[{id:"pack-1",name:"Management pack",description:"Management pack",files:[{name:"outline.pdf"}]},{id:"pack-2",name:"67465 Business Administration Level 3",description:"Legacy administration training",files:[]},...Array.from({length:30},(_,i)=>({id:"extra-"+i,name:"Extra pack "+i,files:[]}))]}};',
  'src/lib/supabase.ts': 'export const supabase={auth:{async getSession(){return{data:{session:{access_token:"test"}}}}},storage:{from(){return{async upload(){return{error:null}},getPublicUrl(path){return{data:{publicUrl:"https://example.invalid/"+path}}}}}}};',
  'src/lib/tenant.ts': 'export const TENANT_ID="test";',
  'src/lib/sync.ts': 'export async function flushKey(){}',
  'src/lib/tokens.ts': 'export const loadContentModel=()=>"gpt-4.1-mini";',
  'src/data/courses/index.ts': 'export const courseStorageKey=id=>id;export const createCourse=(details,modules)=>({id:"custom-test",meta:details,modules});export function saveCustomCourse(course){window.savedCourse=course;localStorage.setItem(course.id,JSON.stringify(course))}export function setActiveCourse(){}',
};
await build({ stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'course-creator-test.tsx', loader: 'tsx' }, bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) { b.onLoad({ filter: /\.[tj]sx?$/ }, args => { const key = args.path.replaceAll('\\', '/').slice(resolve('.').replaceAll('\\', '/').length + 1); return mocks[key] ? { contents: mocks[key], loader: 'tsx' } : undefined; }); } }] });
writeFileSync(join(dir, 'app.css'), readFileSync('src/styles.css', 'utf8'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1200, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
await runBrowserTest(dir, { width: 894, height: 650 });
