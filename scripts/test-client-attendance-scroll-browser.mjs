import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'client-attendance-scroll-'));
const entry = `
import {createRoot} from 'react-dom/client';
import {ClientDashboard} from './src/components/ClientDashboard';
import './src/styles.css';
import './src/pages/client-portal.css';
const tick=()=>new Promise(resolve=>setTimeout(resolve,40));
const assert=(value,message)=>{if(!value)throw Error(message)};
const month=new Date().toISOString().slice(0,7);
const cohort=Array.from({length:40},(_,index)=>({learner_ref:'learner-'+index,name:'Learner '+String(index+1).padStart(2,'0'),programme:'Test qualification',status:'Enrolled',start_date:month+'-01',end_date:null}));
const attendance=Array.from({length:24},(_,index)=>({date:month+'-'+String(index+1).padStart(2,'0'),signer_count:40,rows:Object.fromEntries(cohort.map(learner=>[learner.learner_ref,{name:learner.name}]))}));
(async()=>{try{
 createRoot(document.getElementById('root')).render(<div className="client-portal"><ClientDashboard cohort={cohort} data={{learners:[],attendance}}/></div>);
 await tick();document.querySelector('.client-donut').click();await tick();
 const dialog=document.querySelector('.client-dashboard-modal > div');
 const scroller=dialog.querySelector('.client-table-wrap');
 const header=dialog.querySelector('header');
 const bounds=dialog.getBoundingClientRect();
 assert(bounds.top>=0&&bounds.bottom<=innerHeight+1,'Dialog fits the viewport');
 assert(scroller.clientHeight>50&&scroller.scrollHeight>scroller.clientHeight,'Learner list has a usable vertical scroll area');
 assert(scroller.getBoundingClientRect().bottom<=bounds.bottom+1,'Scroll area is contained in the dialog');
 assert(scroller.tabIndex===0,'Keyboard users can focus the learner scroll area');
 const headerTop=header.getBoundingClientRect().top;
 scroller.scrollTop=scroller.scrollHeight;await tick();
 const last=dialog.querySelector('tbody tr:last-child');
 assert(last.textContent.includes('Learner 40'),'Last learner is included');
 assert(last.getBoundingClientRect().bottom<=scroller.getBoundingClientRect().bottom+1,'Last learner is visible after scrolling to the bottom');
 assert(Math.abs(header.getBoundingClientRect().top-headerTop)<1,'Heading and Close button remain fixed while learners scroll');
 const tableHeading=dialog.querySelector('thead th');
 assert(tableHeading.getBoundingClientRect().top>=scroller.getBoundingClientRect().top-1,'Column headings remain visible');
 assert(scroller.scrollWidth>scroller.clientWidth,'Wide registers can scroll horizontally');
 scroller.scrollLeft=scroller.scrollWidth;await tick();
 assert(scroller.scrollLeft>0,'Horizontal scrolling remains available');
 assert(dialog.querySelector('tbody tr:last-child td:last-child').getBoundingClientRect().right<=scroller.getBoundingClientRect().right+1,'Attendance rate column can be reached');
 header.querySelector('button').click();await tick();
 assert(!document.querySelector('.client-dashboard-modal'),'Close remains usable');
 document.querySelector('.client-progress-donut').click();await tick();
 const progress=document.querySelector('.client-progress-groups');
 assert(progress.scrollHeight>progress.clientHeight,'Long learner progress lists also scroll');
 progress.scrollTop=progress.scrollHeight;await tick();
 assert(progress.scrollTop>0,'Learner progress can reach lower rows');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: last learner reachable, sticky headings and Close button, keyboard focus, horizontal attendance scrolling and long progress lists.';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack}})();`;
await build({
  stdin: { contents: entry, resolveDir: resolve('.'), sourcefile: 'client-scroll-test.tsx', loader: 'tsx' },
  bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic',
  external: ['/chat-wallpaper-*.svg', '/discovery/*', '/fonts/*', '/logos/*'],
  plugins: [{ name: 'course-fixture', setup(builder) {
    builder.onLoad({ filter: /[/\\]src[/\\]data[/\\]course\.ts$/ }, () => ({ contents: 'export const MODULES=[{id:"module-1",name:"Module one",units:[{us:"8968"}]}];', loader: 'ts' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
for (const viewport of [{ width: 1400, height: 700 }, { width: 390, height: 600 }, { width: 1024, height: 450 }]) await runBrowserTest(dir, viewport);
