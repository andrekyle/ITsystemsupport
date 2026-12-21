import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir=mkdtempSync(join(tmpdir(),'attendance-pointer-'));
await build({stdin:{resolveDir:resolve('.'),sourcefile:'attendance-pointer.tsx',loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {AttendancePage} from './src/pages/Attendance';
  import './src/styles.css';
  import './src/design-system.css';
  const now=new Date();
  const day=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
  const key='itss.attendance.'+day;
  const row={name:'Signed',surname:'User',idNumber:'123',arrival:'09:00',race:'',gender:'',signature:'Signed User',signatureImage:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="24"><path d="M1 20 Q40 1 90 20 T210 5" stroke="black" fill="none"/></svg>')};
  localStorage.setItem(key,JSON.stringify({header:{},rows:{signed:row},order:['signed']}));
  localStorage.setItem(key+'.row.signed',JSON.stringify(row));
  window.testRegisterKey=key;
  createRoot(document.getElementById('fixture')).render(<div className="app"><div className="body"><main className="content"><div className="content-inner"><AttendancePage profile={{id:'admin',role:'Admin',name:'Administrator',createdAt:day}} onUpdateProfile={()=>{}}/></div></main></div></div>);
`},bundle:true,outfile:join(dir,'test.js'),jsx:'automatic',define:{'import.meta.env':'{}'},
  loader:{'.svg':'dataurl','.png':'dataurl','.ttf':'dataurl'},
  plugins:[{name:'assets',setup(builder){
    builder.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:'test-url'}));
    builder.onLoad({filter:/.*/,namespace:'test-url'},()=>({contents:'export default "unused";',loader:'js'}));
    builder.onResolve({filter:/^\//},args=>({path:resolve('public',args.path.slice(1))}));
  }}]});
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta charset="UTF-8"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script></body></html>');
for(const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
  await runBrowserTest(dir,viewport,{beforeCheck:async(page,command)=>{
    async function evaluate(expression){
      const result=await command(page,'Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    }
    async function waitFor(expression){
      const ok=await evaluate(`new Promise(resolve=>{let tries=0;const check=()=>{if(${expression})resolve(true);else if(++tries>100)resolve(false);else setTimeout(check,50)};check()})`);
      if(!ok)throw new Error('Timed out waiting for '+expression);
    }
    async function click(expression){
      const point=await evaluate(`(()=>{const el=${expression};if(!el||el.disabled)throw new Error('Missing or disabled pointer target');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await command(page,'Input.dispatchMouseEvent',{type:'mouseMoved',...point});
      await command(page,'Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
      await command(page,'Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
    }
    await waitFor(`document.querySelector('.att-clear')`);
    const toolbarFits=await evaluate(`(()=>{
      const buttons=[...document.querySelectorAll('.att-menu-items > button')];
      return buttons.length>0 && buttons.every(button=>
        button.textContent.trim()==='' && !!button.getAttribute('aria-label') &&
        !!button.querySelector('svg') && (()=>{const b=button.getBoundingClientRect(),s=button.querySelector('svg').getBoundingClientRect();return s.left>=b.left&&s.right<=b.right;})()
      ) && buttons.every((button,index)=>buttons.slice(index+1).every(other=>{
        const a=button.getBoundingClientRect(),b=other.getBoundingClientRect();
        return a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;
      }));
    })()`);
    if(!toolbarFits)throw new Error('Attendance toolbar: '+JSON.stringify(await evaluate(`[...document.querySelectorAll('.att-menu-items > button')].map(b=>({text:b.textContent,label:b.getAttribute('aria-label'),scroll:b.scrollWidth,client:b.clientWidth,rect:b.getBoundingClientRect().toJSON()}))`)));
    if(process.argv.includes('--layout-only')){
      await evaluate(`document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: attendance toolbar icons fit, actions do not overlap and accessible names are present (${viewport.width}px).';`);
      return;
    }
    await click(`document.querySelector('.att-clear')`);
    await waitFor(`document.querySelector('[role="dialog"]')`);
    await click(`[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent==='Remove learner')`);
    await waitFor(`!document.querySelector('.att-clear')`);
    const removed=await evaluate(`!localStorage.getItem(window.testRegisterKey+'.row.signed')&&!JSON.parse(localStorage.getItem(window.testRegisterKey)).rows.signed`);
    if(!removed)throw new Error('Pointer confirmation did not remove the signed row');
    await evaluate(`document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: real pointer clicks remove an image-signed row in the app layout (${viewport.width}px).';`);
  }});
}
