import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'occupational-heading-loader-'));
const entry=`
import {StrictMode} from 'react';import {createRoot} from 'react-dom/client';
import {OccupationalHeadingLoader} from './src/components/OccupationalHeadingLoader';
window.confirm=window.alert=window.prompt=()=>{throw Error('Unexpected browser dialog')};
const code=kind=>'242101-000-00-'+kind+'-01';
window.fixture={id:'custom-old',meta:{title:'Consulting',saqaId:'118741',nqfLevel:5,credits:244,time:''},blurb:'Consulting course',modules:[{id:'knowledge',name:'Knowledge Modules',occupationalKind:'KM',units:[{us:code('KM'),title:'Existing knowledge title',nqf:5,credits:5,description:'Existing summary',outcomes:['Apply knowledge'],dates:'',time:''}]},{id:'practical',name:'Practical Skills Modules',occupationalKind:'PM',units:[],resourceFolders:[{id:'files',name:'Module files',files:[{id:'original',path:'tenant/shared/original.pdf'}]}]},{id:'work',name:'Work Experience Modules',occupationalKind:'WM',units:[]}]};
let calls=0;let fail=true;
window.fetch=async(url,init)=>{if(url!=='/api/occupational-metadata')throw Error('Unexpected '+url);calls++;const body=JSON.parse(init.body);if(!body.includeKinds.includes('PM')||!body.includeKinds.includes('WM'))throw Error('Both empty heading lists required');if(fail)return Response.json({error:'Temporary SAQA failure'},{status:502});return Response.json({qualification:{saqaId:'118741',title:'Consulting',nqfLevel:5,credits:244,description:'Course summary'},sourceUrl:'https://allqs.saqa.org.za/showQualification.php?id=118741',units:['KM','PM','WM'].map(kind=>({us:code(kind),sourceCode:code(kind),title:kind+' verified title',nqf:5,credits:5,description:'Verified summary',outcomes:['Apply the module skills']}))})};
createRoot(document.getElementById('root')).render(<StrictMode><OccupationalHeadingLoader/></StrictMode>);
const tick=()=>new Promise(r=>setTimeout(r,30));const assert=(value,message)=>{if(!value)throw Error(message)};const until=async check=>{for(let i=0;i<150;i++){if(check())return;await tick()}throw Error('Timed out: '+document.body.textContent)};
(async()=>{try{await until(()=>document.querySelector('[role=alert]'));assert(calls===1,'Opening an empty heading automatically researches once, including StrictMode');assert(!window.saved,'Failure preserves the original course');fail=false;[...document.querySelectorAll('button')].find(button=>button.textContent==='Retry loading module tiles').click();await until(()=>window.saved);assert(calls===2,'Retry issues one additional batch');assert(window.saved.modules[1].units[0].us===code('PM'),'Fill practical heading');assert(window.saved.modules[2].units[0].us===code('WM'),'Fill workplace heading');assert(window.saved.modules[0].units[0].title==='Existing knowledge title','Existing learning content remains unchanged');assert(window.saved.modules[1].resourceFolders[0].files[0].path==='tenant/shared/original.pdf','Keep old uploads');document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: existing headings populate automatically, one research batch, inline failure/retry, correct child groups and preserved uploads.'}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
const mocks={
 'src/data/courses/index.ts':'export const activeCourse=()=>structuredClone(window.fixture);export const courseStorageKey=id=>id;export function saveCourseEdits(original,next){window.saved=next;return next}',
 'src/lib/supabase.ts':'export const supabase={auth:{async getSession(){return{data:{session:{access_token:"test"}}}}}};',
 'src/lib/tokens.ts':'export const loadContentModel=()=>"gpt-4.1-mini";',
 'src/lib/courseCovers.ts':'export async function ensureCourseCovers(next){return next}',
 'src/lib/sync.ts':'export async function flushKey(){await new Promise(()=>{})}',
};
await build({stdin:{contents:entry,resolveDir:resolve('.'),sourcefile:'heading-loader-test.tsx',loader:'tsx'},bundle:true,outfile:join(dir,'test.js'),jsx:'automatic',plugins:[{name:'mocks',setup(b){b.onLoad({filter:/\.[tj]sx?$/},args=>{const key=args.path.replaceAll('\\','/').slice(resolve('.').replaceAll('\\','/').length+1);return mocks[key]?{contents:mocks[key],loader:'tsx'}:undefined})}}]});
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1200,height:900});
