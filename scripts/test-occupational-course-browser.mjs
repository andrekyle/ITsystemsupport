import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'occupational-course-'));
const entry = `
import {createRoot} from 'react-dom/client';
import {CourseCreator} from './src/components/CourseCreator';
const tick=()=>new Promise(r=>setTimeout(r,25));
const until=async check=>{for(let i=0;i<200;i++){if(check())return;await tick()}throw Error('Timed out: '+document.body.textContent)};
const assert=(value,message)=>{if(!value)throw Error(message)};
const sourceUrl='https://allqs.saqa.org.za/showQualification.php?id=118741';
const codes=Array.from({length:20},(_,index)=>'242101-000-00-KM-'+String(index+1).padStart(2,'0'));
const practicalCodes=Array.from({length:7},(_,i)=>'242101-000-00-PM-'+String(i+1).padStart(2,'0'));const workCodes=Array.from({length:7},(_,i)=>'242101-000-00-WM-'+String(i+1).padStart(2,'0'));
let researchCalls=0;let coverCalls=0;
const originalFetch=window.fetch;
window.fetch=async(url,init)=>{
 if(String(url).startsWith('data:'))return originalFetch(url);
 if(url==='/api/qualification-pack')return Response.json({draft:{qualification:{title:'Pack',saqaId:'',nqfLevel:null,credits:null,description:''},modules:[{name:'Knowledge Modules',description:'Knowledge group',outcomes:['Apply business knowledge'],units:[],resourceFolders:[...codes.map(name=>({name,sourcePath:'Knowledge/'+name})),{name:'Practical Skill Modules',sourcePath:'Knowledge/Practical Skill Modules'},{name:'Work Experience Modules',sourcePath:'Knowledge/Work Experience Modules'}]}],issues:['Qualification SAQA ID, NQF level, and credits are missing.']}});
 if(url==='/api/occupational-metadata'){
  researchCalls++;const body=JSON.parse(init.body);assert(body.qualificationId==='','Missing qualification is discovered automatically');assert(body.codes.length===20,'Research all twenty coded folders in one batch');assert(body.includeKinds.includes('PM')&&body.includeKinds.includes('WM'),'Ask SAQA for the child modules of both headings');
  return Response.json({qualification:{saqaId:'118741',title:'Occupational Certificate: Small Business Consultant',nqfLevel:5,credits:244,description:'Consult and guide small businesses.'},sourceUrl,units:[...codes,...practicalCodes,...workCodes].map((us,index)=>({us,title:'Verified module '+(index+1),nqf:5,credits:5,sourceCode:us,description:'Source based module summary.',outcomes:['Apply the verified module principles.']}))});
 }
 if(url==='/api/cover-image'){coverCalls++;return Response.json({image:'data:image/jpeg;base64,/9j/2Q=='})}
 throw Error('Unexpected request '+url);
};
(async()=>{try{
 localStorage.clear();createRoot(document.getElementById('root')).render(<CourseCreator initialPackId="pack-1" onClose={()=>{}}/>);
 await until(()=>[...document.querySelectorAll('button')].some(button=>button.textContent==='Read qualification pack'));
 [...document.querySelectorAll('button')].find(button=>button.textContent==='Read qualification pack').click();
 await until(()=>document.querySelector('[aria-label="Qualification pack review"]')&&!document.querySelector('[role=progressbar]'));
 assert(!document.querySelector('[role=alert]'),'Research finishes without errors');
 assert(document.body.textContent.includes('Verified module 20'),'Module titles are filled automatically');
 const id=[...document.querySelectorAll('label')].find(label=>label.querySelector('span')?.textContent==='SAQA ID').querySelector('input');
 assert(id.value==='118741','Qualification ID is discovered and filled');
 assert(document.querySelector('a[href="'+sourceUrl+'"]'),'Review displays a clickable official source');
 assert(!document.body.textContent.includes('cannot be looked up'),'Obsolete repeated lookup warnings are removed');
 [...document.querySelectorAll('button')].find(button=>button.textContent==='Create course and tiles').click();
 await until(()=>window.savedCourse||document.querySelector('[role=alert]'));
 assert(window.savedCourse,'Completed research passes course validation: '+document.body.textContent);
 assert(researchCalls===1,'Saving reuses completed research');
 assert(coverCalls===37,'Generate three heading covers and all 34 learning tile covers');assert(window.savedCourse.modules.length===3,'Create three heading tiles');
 assert(window.savedCourse.modules[0].units.length===20,'All coded folders become learning tiles');
 assert(window.savedCourse.modules[0].units[19].outcomes.length>0,'Required outcomes survive saving');
 assert(window.savedCourse.modules[0].units[0].metadataSource===sourceUrl,'Official provenance survives saving');
 const practical=window.savedCourse.modules.find(module=>module.occupationalKind==='PM');const workplace=window.savedCourse.modules.find(module=>module.occupationalKind==='WM');
 assert(practical.name==='Practical Skills Modules'&&practical.units.length===7&&practical.units.every(unit=>unit.us.includes('-PM-')),'Practical heading contains only its practical learning tiles');
 assert(workplace.name==='Work Experience Modules'&&workplace.units.length===7&&workplace.units.every(unit=>unit.us.includes('-WM-')),'Workplace heading contains only its workplace learning tiles');
 assert(practical.resourceFolders[0].files.length===1&&workplace.resourceFolders[0].files.length===1,'Keep the original folder files inside their headings');
 assert(document.documentElement.scrollWidth<=innerWidth,'No horizontal overflow');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: automatic SAQA discovery, twenty populated KM tiles, source links, validated save and uncoded resource files.';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
const mocks = {
  'src/store.ts': 'export function useOnboardingPacks(){return{packs:[{id:"pack-1",name:"Consulting pack",files:[{id:"practical",name:"practical.pdf",relativePath:"Knowledge/Practical Skill Modules/practical.pdf",path:"tenant/shared/practical.pdf"},{id:"workplace",name:"workplace.pdf",relativePath:"Knowledge/Work Experience Modules/workplace.pdf",path:"tenant/shared/workplace.pdf"}]}]}}',
  'src/lib/supabase.ts': 'export const supabase={auth:{async getSession(){return{data:{session:{access_token:"test"}}}}},storage:{from(){return{async upload(){return{error:null}},getPublicUrl(path){return{data:{publicUrl:"https://example.invalid/"+path}}}}}}};',
  'src/lib/tenant.ts': 'export const TENANT_ID="test";',
  'src/lib/sync.ts': 'export async function flushKey(){}',
  'src/lib/tokens.ts': 'export const loadContentModel=()=>"gpt-4.1-mini";',
  'src/data/courses/index.ts': 'import{validateCourseDetails,validateCourseModules}from"../../lib/courseMetadata";export const courseStorageKey=id=>id;export function createCourse(details,modules){validateCourseDetails(details,true);validateCourseModules(modules,details.unitCounts,details);return{id:"custom-test",meta:details,modules:modules.map((module,index)=>({...module,id:"module-"+index,resourceFolders:module.resourceFolders?.map(folder=>({...folder,id:crypto.randomUUID(),files:[]}))}))}}export function saveCustomCourse(course){window.savedCourse=course}export function setActiveCourse(){}',
};
await build({ stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'occupational-course-test.tsx', loader: 'tsx' }, bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) {
  b.onLoad({filter:/\.[tj]sx?$/},args=>{const key=args.path.replaceAll('\\','/').slice(resolve('.').replaceAll('\\','/').length+1);return mocks[key]?{contents:mocks[key],loader:'tsx'}:undefined});
} }] });
writeFileSync(join(dir,'app.css'),readFileSync('src/styles.css','utf8'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1200,height:900});
await runBrowserTest(dir,{width:390,height:844});
