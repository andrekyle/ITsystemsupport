import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'client-curriculum-'));
await build({stdin:{resolveDir:resolve('.'),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client';import {ClientDashboard} from './src/components/ClientDashboard';
const root=createRoot(document.getElementById('fixture'));const tick=()=>new Promise(resolve=>setTimeout(resolve,60));const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
const cohort=[{learner_ref:'a',name:'Learner A',programme:'Client qualification',start_date:null,end_date:null},{learner_ref:'b',name:'Learner B',programme:'Client qualification',start_date:null,end_date:null}];
const full={'Lesson & Training Aids':true,'Formative Assessment':true,'Summative Assessment':true,'POE Evidence':true};
async function test(){
 localStorage.setItem('itss.activeCourse','itss');
 root.render(<ClientDashboard data={{learners:[],attendance:[]}} cohort={cohort}/>);await tick();
 assert(!document.querySelector('.client-module-list progress'),'No default modules without assignment');
 assert(document.querySelector('.client-module-card').textContent.includes('No qualification assigned'),'Explicit unassigned state');
 const curriculum={course_id:'custom-q',title:'Client-specific qualification',modules:[{id:'one',name:'Client module A',units:[{us:'123'},{us:'456'}]}],learners:[{learner_ref:'a',name:'A',progress:{units:{'123':{activities:full}}}}]};
 root.render(<ClientDashboard data={{learners:[],attendance:[]}} cohort={cohort} curriculum={curriculum}/>);await tick();
 assert(document.querySelector('.client-module-card').textContent.includes('Client-specific qualification'),'Assigned title displayed');
 assert(document.querySelector('.client-module-list progress').value===.25,'Missing learners count toward cohort denominator');
 assert(document.querySelector('.client-module-list').textContent.includes('of 2'),'Unit count comes from assigned qualification');
 assert(!document.querySelector('.client-module-card').textContent.includes('Personal Development'),'No browser-active qualification leakage');
 root.render(<ClientDashboard data={null} cohort={[]} curriculum={{...curriculum,title:'Different client',modules:[{id:'two',name:'Second module',units:[{us:'789'}]}],learners:[]}}/>);await tick();
 assert(!document.querySelector('.client-module-card').textContent.includes('Client module A'),'Switching client removes previous modules');
 assert(document.querySelector('.client-module-card').textContent.includes('No learners have been published'),'Empty cohort not fabricated');
 assert(document.documentElement.scrollWidth<=innerWidth,'Dashboard fits viewport');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: assigned curriculum, no defaults, client switching, cohort denominator and responsive layout';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
`},bundle:true,jsx:'automatic',outfile:join(dir,'test.js'),define:{'import.meta.env':'{}'}});
writeFileSync(join(dir,'app.css'),readFileSync('src/styles.css','utf8')+readFileSync('src/pages/client-portal.css','utf8'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><main class="client-portal"><div id="fixture"></div></main><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:900});await runBrowserTest(dir,{width:390,height:844});
