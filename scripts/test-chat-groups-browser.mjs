import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'chat-groups-'));
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
import {useState} from 'react';import {createRoot} from 'react-dom/client';
import {ChatGroupSidebar,ChatGroupConversation} from './src/components/ChatGroups';
window.groupsTest={groups:[],messages:[],admin:false,failCreate:false,failSend:false,allowRead:true};
const me={id:'me',name:'Current User',role:'Super User',cloudUserId:'00000000-0000-0000-0000-000000000001'};
const people=[{id:'peer',name:'Alice Example',role:'Learner',cloudUserId:'00000000-0000-0000-0000-000000000002'},{id:'offline',name:'No Cloud Account',role:'Learner'}];
function App(){const [group,setGroup]=useState(null);return <div className={'chat-page'+(group?' has-open':'')}><div className={'chat-layout'+(group?' has-open':'')}><aside className="chat-side card"><ChatGroupSidebar me={me} people={people} course="itss" selectedId={group?.id} onSelect={setGroup}/></aside><section className="chat-main card">{group&&<ChatGroupConversation key={group.id} group={group} me={me} people={people} onBack={()=>setGroup(null)}/>}</section></div></div>}
const root=createRoot(document.getElementById('fixture'));const tick=()=>new Promise(resolve=>setTimeout(resolve,100));const assert=(ok,message)=>{if(!ok)throw Error(message)};
async function click(text){const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);assert(button,'Missing '+text);assert(!button.disabled,'Disabled '+text);button.click();await tick()}
async function fill(selector,text){const input=document.querySelector(selector);Object.getOwnPropertyDescriptor(input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));await tick()}
async function run(){
 root.render(<App/>);await tick();await tick();
 assert(!document.body.textContent.includes('Create admin group'),'Editable profile role cannot expose admin group controls');
 await click('New group');assert(document.querySelector('dialog').open,'Group editor is an app dialog');
 assert(!document.querySelector('dialog').textContent.includes('No Cloud Account'),'Only cloud contacts can be selected');
 await fill('dialog input:not([type])','Study team');await fill('dialog input[type=search]','Nobody');assert(document.querySelector('dialog').textContent.includes('No matching'),'Member search feedback');
 await fill('dialog input[type=search]','Alice');document.querySelector('dialog input[type=checkbox]').click();await tick();
 window.groupsTest.failCreate=true;await click('Create group');assert(document.querySelector('dialog [role=alert]'),'Failed creation shows error and preserves draft');
 assert(document.querySelector('dialog input:not([type])').value==='Study team','Group name preserved on failure');
 window.groupsTest.failCreate=false;await click('Create group');await tick();
 assert(!document.querySelector('dialog'),'Created group opens its conversation');
 assert(window.groupsTest.groups[0].members.length===1,'Selected recipients sent once');
 assert(document.querySelector('.chat-group-conversation h2').textContent==='Study team','Created group selected');
 await fill('.chat-group-compose textarea','Hello <b>group</b>');window.groupsTest.failSend=true;await click('Send');
 assert(document.querySelector('.chat-group-compose textarea').value.includes('Hello'),'Failed send preserves draft');
 window.groupsTest.failSend=false;await click('Send');await tick();
 assert(document.querySelector('.chat-group-messages article p').textContent==='Hello <b>group</b>','Messages render safely as text');
 assert(!document.querySelector('.chat-group-messages b'),'Message text cannot create markup');
 assert(!document.querySelector('.chat-group-compose textarea').value,'Successful send clears composer');
 assert(document.documentElement.scrollWidth<=innerWidth,'Group conversation fits viewport');
 window.groupsTest.allowRead=false;await new Promise(resolve=>setTimeout(resolve,5200));
 assert(!document.querySelector('.chat-group-messages article'),'Revoked access clears displayed history');
 assert(document.querySelector('.chat-group-error'),'Revoked access reported');
 document.querySelector('[aria-label="Back to chats"]').click();await tick();
 window.groupsTest.admin=true;window.groupsTest.allowRead=true;root.render(<App key="admin"/>);await tick();await tick();
 await click('Create admin group');await tick();assert(document.querySelector('.chat-group-conversation h2').textContent==='Admin group','Admin room opens');
 assert(document.querySelector('.chat-group-conversation header p').textContent.includes('Only current administrators'),'Admin-only membership explained');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: group creation, member search, admin controls, sending, failure recovery, revoked-access clearing and responsive layout.';
}run().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent='FAIL: '+error.message});
` }, bundle: true, outfile: join(dir, 'test.js'), jsx: 'automatic', logLevel: 'silent', plugins: [{ name: 'group-fixtures', setup(build) {
  build.onLoad({ filter: /[/\\]lib[/\\]supabase\.ts$/ }, () => ({ loader: 'ts', contents: `export const supabase={auth:{getUser:async()=>({data:{user:{id:'00000000-0000-0000-0000-000000000001'}}})}};` }));
  build.onLoad({ filter: /[/\\]lib[/\\]chatGroups\.ts$/ }, () => ({ loader: 'ts', contents: `
export function groupChatError(error){return error.message}
export async function loadChatGroups(){return {groups:window.groupsTest.groups,admin:window.groupsTest.admin}}
export async function createChatGroup(name,course,members){const s=window.groupsTest;if(s.failCreate)throw Error('Group creation failed');const group={id:'group',name,course_id:course,kind:'group',members};s.groups.push(group);return group}
export async function openAdminChatGroup(){if(!window.groupsTest.admin)throw Error('Only admins');const group={id:'admin',name:'Admin group',kind:'admin'};window.groupsTest.groups.push(group);return group}
export async function loadGroupMessages(id){if(!window.groupsTest.allowRead)throw Error('Group no longer available');return window.groupsTest.messages.filter(m=>m.group_id===id)}
export async function sendGroupMessage(id,body){const s=window.groupsTest;if(s.failSend)throw Error('Send failed');const message={id:String(s.messages.length+1),group_id:id,sender_user_id:'00000000-0000-0000-0000-000000000001',sender_name:'Current User',body,sent_at:new Date().toISOString()};s.messages.push(message);return message}
` }));
} }] });
writeFileSync(join(dir, 'app.css'), ['src/styles.css', 'src/pages/chat-sidebar.css', 'src/design-system.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1280, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
