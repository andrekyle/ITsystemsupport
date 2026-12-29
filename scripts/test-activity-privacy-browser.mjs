import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'activity-privacy-'));
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
import {createRoot} from 'react-dom/client';
import {ChatPage} from './src/pages/Chat';
import {canViewActivity} from './src/lib/activityVisibility';
const root=createRoot(document.getElementById('fixture'));
const tick=()=>new Promise(resolve=>setTimeout(resolve,180));
function assert(value,message){if(!value)throw Error(message)}
const learner={id:'student',name:'Student',role:'Learner',createdAt:'2026-01-01',cohortId:'A'};
const admin={id:'admin',name:'Administrator',role:'Admin',cloudUserId:'admin-auth',createdAt:'2026-01-01',lastLogin:'2026-12-01T12:00:00Z'};
async function run(){
 assert(!canViewActivity(learner,admin),'Students cannot view administrator activity');
 assert(!canViewActivity(learner,{...admin,role:'Super User'}),'Students cannot view super-user activity');
 assert(!canViewActivity(learner,{...admin,role:'Facilitator'},'admin-auth'),'Admin identity remains private under a directory role alias');
 assert(!canViewActivity(learner,{role:'Facilitator'},'admin-auth','admin-auth'),'Cloud-owner aliases remain private');
 assert(canViewActivity(learner,{role:'Learner'}),'Classmate activity remains visible');
 assert(canViewActivity(admin,admin),'Administrators retain activity visibility');
 for(const role of ['Admin','Super User']){
  for(const recent of [false,true]){
   const person={...admin,role,lastLogin:recent?new Date().toISOString():admin.lastLogin};
   localStorage.setItem('itss.profiles',JSON.stringify([learner,person]));
   root.render(<ChatPage key={role+recent} profile={learner} route={{page:'chat',studentId:person.id}} navigate={()=>{}}/>);await tick();await tick();
   const header=document.querySelector('.chat-head');
   assert(header?.textContent.includes('Administrator'),'Students retain administrator contact access');
   assert(!header.textContent.includes('last seen')&&!header.textContent.includes('Online now'),'No administrator activity text is rendered for students');
   assert(!header.querySelector('.presence-dot'),'No administrator online dot is rendered for students');
  }
 }
 localStorage.setItem('itss.profiles',JSON.stringify([admin,{...learner,lastLogin:'2026-12-01T12:00:00Z'}]));
 root.render(<ChatPage key="staff" profile={admin} route={{page:'chat',studentId:learner.id}} navigate={()=>{}}/>);await tick();await tick();
 assert(document.querySelector('.chat-head')?.textContent.includes('last seen'),'Staff retain last-seen information');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: student/admin activity privacy, online dots, historical timestamps, identity aliases and staff visibility.';
}
run().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack||error.message;});
` }, bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic', logLevel: 'silent', plugins: [{ name: 'offline-chat', setup(builder) {
  builder.onLoad({ filter: /[\\/]supabase\.ts$/ }, () => ({ loader: 'js', contents: 'export const supabase=null, cloudEnabled=false, SUPABASE_URL="", SUPABASE_ANON_KEY=""; export const makeHeadlessClient=()=>null;' }));
  builder.onLoad({ filter: /[\\/]notify\.ts$/ }, () => ({ loader: 'js', contents: 'export async function ensureNotifyPermission(){} export function notifyIncomingChat(){} export function showSystemNotification(){}' }));
  builder.onResolve({ filter: /^\// }, args => ({ path: resolve('public', args.path.slice(1)) }));
} }], loader: { '.svg': 'dataurl', '.png': 'dataurl' }, define: { 'import.meta.env': '{}' } });
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1200, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
