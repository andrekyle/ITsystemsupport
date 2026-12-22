import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'course-resource-folders-'));
const entry = `
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CourseResourceFolders} from './src/components/CourseResourceFolders';
window.fixture={id:'custom-test',modules:[{id:'m1',resourceFolders:[{id:'folder1',name:'Practical Skill Modules',files:[]}]}]};
window.manager=true;window.failSecond=true;window.uploads=0;window.saved=0;
function App(){const [course,setCourse]=useState(structuredClone(window.fixture));return <div className="module-unit-grid"><CourseResourceFolders course={course} module={course.modules[0]} editing={false} canManage={window.manager} disabled={false} onChange={update=>setCourse(current=>{const next=structuredClone(current);update(next);return next})}/></div>}
const root=createRoot(document.getElementById('root'));const render=()=>root.render(<App key={String(window.manager)}/>);render();
const tick=()=>new Promise(r=>setTimeout(r,30));
const assert=(value,message)=>{if(!value)throw Error(message)};
const until=async check=>{for(let i=0;i<150;i++){if(check())return;await tick()}throw Error('Timed out')};
const click=text=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(text));assert(button,'Missing '+text);button.click()};
const choose=names=>{const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();for(const name of names)transfer.items.add(new File(['test'],name,{type:'application/pdf'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}))};
(async()=>{try{
 await until(()=>document.querySelector('.resource-folder-tile'));click('Open files');await tick();
 assert(document.querySelector('[role=dialog]'),'Folder opens');assert(document.body.textContent.includes('No files yet'),'Empty state');
 choose(['first.pdf','second.pdf']);await until(()=>document.querySelector('[role=alert]'));
 assert(window.fixture.modules[0].resourceFolders[0].files.length===1,'Successful file survives later upload failure');assert(document.body.textContent.includes('first.pdf'),'Saved upload visible');assert(window.saved===1,'Successful file synced');
 window.failSecond=false;choose(['second.pdf']);await until(()=>document.body.textContent.includes('Files uploaded.'));
 assert(window.fixture.modules[0].resourceFolders[0].files.length===2,'Retry adds remaining file');
 click('Download');await tick();assert(window.downloaded==='first.pdf','Download original file');
 click('Close');await tick();click('Open files');await tick();assert(document.querySelectorAll('.resource-folder-files li').length===2,'Files survive reopening');
 assert(document.documentElement.scrollWidth<=innerWidth,'No horizontal overflow');click('Close');await tick();
 window.manager=false;render();await tick();click('Open files');await tick();assert(!document.querySelector('input[type=file]'),'Learners cannot upload');assert(document.querySelectorAll('.resource-folder-files li').length===2,'Learners can access shared files');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: folder tile, upload, partial failure/retry, persistence, download, learner access and responsive layout.';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
const mocks = {
  'src/data/courses/index.ts': 'export const activeCourse=()=>structuredClone(window.fixture);export const courseStorageKey=id=>id;export function saveCourseEdits(original,next){window.fixture=structuredClone(next);return next}',
  'src/lib/supabase.ts': 'export const supabase=null;',
  'src/lib/files.ts': 'export async function uploadFile(prefix,file,progress){if(!prefix.startsWith("shared/course-resources/"))throw Error("Files must use shared tenant storage");window.uploads++;if(window.failSecond&&window.uploads===2)throw Error("Upload interrupted");progress(100);return{name:file.name,size:file.size,type:file.type,data:"data:application/pdf;base64,dGVzdA==",uploadedAt:new Date().toISOString()}}export async function downloadDoc(doc){window.downloaded=doc.name}',
  'src/lib/sync.ts': 'export async function flushKey(){window.saved++}',
};
await build({ stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'resource-folders-test.tsx', loader: 'tsx' }, bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) {
  b.onLoad({ filter: /\.[tj]sx?$/ }, args => { const key=args.path.replaceAll('\\','/').slice(resolve('.').replaceAll('\\','/').length+1);return mocks[key]?{contents:mocks[key],loader:'tsx'}:undefined; });
} }] });
writeFileSync(join(dir, 'app.css'), readFileSync('src/styles.css', 'utf8'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1200, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
