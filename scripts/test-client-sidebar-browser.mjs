import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'client-sidebar-'));
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
import {createRoot} from 'react-dom/client';
import {ClientAccessPanel} from './src/components/ClientAccessPanel';
const assert=(condition,message)=>{if(!condition)throw Error(message)};
const tick=()=>new Promise(resolve=>setTimeout(resolve,50));
async function test(){
 createRoot(document.getElementById('fixture')).render(<ClientAccessPanel learners={[]} cloud={null}/>);
 await tick(); await tick();
 const trigger=document.querySelector('.client-management-footer > button');
 assert(trigger,'Portal management button at bottom');
 assert(!document.querySelector('.client-management-sidebar'),'Management menu hidden initially');
 assert(!document.querySelector('form'),'Forms hidden until opened');
 for(let index=0;index<3;index++){
  trigger.focus(); trigger.click(); await tick();
  const dialog=document.querySelector('dialog');
  assert(dialog?.open && dialog.matches(':modal'),'Button opens side panel');
  assert(dialog.contains(document.activeElement),'Focus moves into panel');
  const bounds=dialog.getBoundingClientRect();
  assert(bounds.right < innerWidth && bounds.right >= innerWidth-21 && bounds.top > 0,'Panel inset from right edge');
  assert(bounds.bottom < innerHeight && bounds.height > innerHeight-50,'Panel inset vertically');
  const search=dialog.querySelector('input[type=search]');
  const searchFor=value=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,value);search.dispatchEvent(new Event('input',{bubbles:true}));};
  searchFor('cohort'); await tick();
  assert(dialog.querySelectorAll('.client-management-sidebar button').length===1,'Search filters tools');
  searchFor('no matching tool'); await tick();
  assert(dialog.querySelector('.client-management-empty'),'Search shows empty state');
  searchFor(''); await tick();
  const buttons=[...dialog.querySelectorAll('.client-management-sidebar button')];
  assert(buttons.length===3,'Three management actions inside panel');
  buttons[index].click(); await tick();
  assert(dialog.querySelector(index===1?'input[type=date]':'form'),'Correct form rendered');
  assert(dialog.scrollWidth<=dialog.clientWidth+1,'Panel fits narrow viewport');
  if(index===2){
   const category=dialog.querySelector('.nice-select-btn');
   for(const label of ['Programme','Programme','Reports']){
    category.click(); await tick();
    assert(category.getAttribute('aria-expanded')==='true','Category opens');
    const option=[...dialog.querySelectorAll('[role=option]')].find(option=>option.textContent.trim()===label);
    option.querySelector('.nice-select-opt-label').click(); await tick();
    assert(category.textContent.trim()===label,'Selected category updates');
    assert(category.getAttribute('aria-expanded')==='false' && !dialog.querySelector('[role=listbox]'),'Category closes after selection');
    assert(dialog.open,'Choosing category keeps side panel open');
   }
  }

  dialog.querySelector('.client-management-back').click(); await tick();
  assert(dialog.querySelectorAll('.client-management-sidebar button').length===3,'Back returns to management menu');
  if(index===1){dialog.dispatchEvent(new Event('cancel',{cancelable:true}));}
  else {dialog.querySelector('[aria-label="Close dialog"]').click();}
  await tick();
  assert(!document.querySelector('dialog'),'Panel closes');
  assert(document.activeElement===trigger,'Focus returns to bottom button');
 }
 assert(document.documentElement.scrollWidth<=innerWidth,'Page fits viewport');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: sidebar actions, modal content, focus restoration, dismissal and responsive layout';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
` }, bundle: true, external: ['/logos/*', '/discovery/*'], jsx: 'automatic', outfile: join(dir,'test.js'), define: {'import.meta.env':'{}'}, plugins: [{name:'mock-portal',setup(builder){builder.onLoad({filter:/ClientAccessPanel\.tsx$/},args=>({loader:'tsx',contents:readFileSync(args.path,'utf8').replace("import { supabase } from '../lib/supabase';",`const supabase = {from:()=>({select:()=>({eq:()=>({order:async()=>({data:[],error:null}),maybeSingle:async()=>({data:null,error:null})})})}),auth:{getSession:async()=>({data:{session:null}})}};`)}));}}] });
writeFileSync(join(dir,'app.css'),readFileSync('src/styles.css','utf8')+readFileSync('src/pages/evidence-register.css','utf8'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="evidence-register-page"><div id="fixture"></div></main><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:900});
await runBrowserTest(dir,{width:390,height:844});
