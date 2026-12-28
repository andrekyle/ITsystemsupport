import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { runBrowserTest } from './browser-test-runner.mjs';

const portal = readFileSync('src/pages/ClientPortal.tsx', 'utf8');
assert.match(portal, /data-client-help-nav/, 'Portal sidebar exposes How to');
assert.match(portal, /canManage=\{canManageRegional \|\| canManagePublications\}/, 'Management guides use the loaded permissions');
assert.match(portal, /visible=\{portalTab === 'help'\}/, 'Help is wired to its own portal tab');
const dir = mkdtempSync(join(tmpdir(), 'client-howto-'));
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ClientPortalHowTo} from './src/components/ClientPortalHowTo';
import {CLIENT_PORTAL_GUIDES} from './src/lib/clientPortalGuides';
const root=createRoot(document.getElementById('fixture'));
const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
function assert(ok,message){if(!ok)throw Error(message)}
function App({manager=false,regional=true,assistant=false}){
 const [tab,setTab]=useState('help');
 return <main className={'client-portal client-mpact client-tab-'+tab}><nav><button data-client-help-nav onClick={()=>setTab('help')}>How to</button></nav><div className="client-main-panels"><ClientPortalHowTo visible={tab==='help'} regional={regional} canManage={manager} assistant={assistant} onNavigate={setTab}/><section className="client-dashboard">Dashboard fixture</section><section className="client-evidence-panel client-panel">Documents fixture</section><section className="client-account-page">Account fixture</section></div><output id="current-tab">{tab}</output></main>
}
async function click(text){const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);assert(button,'Missing button '+text);button.click();await tick();}
async function task(title){const button=[...document.querySelectorAll('.client-howto-task')].find(b=>b.querySelector('strong').textContent===title);assert(button,'Missing guide '+title);button.click();await tick();}
async function search(text){const input=document.querySelector('#client-howto-search');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));await tick();}
function fits(){assert(document.documentElement.scrollWidth<=innerWidth,'Help fits viewport');}
async function run(){
 assert(new Set(CLIENT_PORTAL_GUIDES.map(g=>g.id)).size===CLIENT_PORTAL_GUIDES.length,'Unique guide IDs');
 assert(CLIENT_PORTAL_GUIDES.every(g=>g.steps.length>=3&&g.steps.every(Boolean)),'Every guide has actionable steps');
 root.render(<App/>);await tick();
 assert(document.querySelector('.client-howto-page').getBoundingClientRect().height>0,'How-to page visible');
 assert(getComputedStyle(document.querySelector('.client-dashboard')).display==='none','Other portal panels hidden on help');
 assert(!document.body.textContent.includes('Publish a document to Registers'),'Read-only users do not see management guides');
 assert(!document.body.textContent.includes('Ask the AI Assistant'),'Assistant guide follows account access');
 await search('register');
 assert(document.querySelectorAll('.client-howto-task').length>0,'Search finds register guides');
 await task('Find attendance register PDFs');
 assert(document.activeElement.tagName==='H2','Opened guide receives keyboard focus');
 assert(document.querySelectorAll('.client-howto-steps li').length===4,'All steps can be read before starting');
 await click('Follow in the portal');
 assert(document.querySelector('#current-tab').textContent==='documents','Guide opens correct portal section');
 assert(!document.querySelector('.client-howto-page'),'Guide library leaves the task workspace');
 assert(document.querySelector('.client-howto-dock'),'Steps stay available while working');
 await click('Next step');assert(document.querySelector('.client-howto-dock [role=status]').textContent.includes('Registers'),'Next step advances instructions');
 await click('Previous');assert(document.querySelector('.client-howto-dock [role=status]').textContent.includes('Open Evidence'),'Previous restores prior instruction');
 document.querySelector('.client-howto-dock-toggle').click();await tick();
 assert(!document.querySelector('.client-howto-dock-content'),'Guide can minimize to leave room for portal controls');
 document.querySelector('.client-howto-dock-toggle').click();await tick();fits();
 await click('View all steps');assert(document.querySelector('#current-tab').textContent==='help','All steps returns to help');
 await click('All guides');await search('zzzz-nothing');assert(document.body.textContent.includes('No matching guides'),'Helpful empty search state');
 await click('Show all guides');fits();
 root.render(<App key="manager" manager/>);await tick();
 await task('Publish a document to Registers');await click('Follow in the portal');
 assert(document.querySelector('#current-tab').textContent==='regional','Publication guide opens regional documents');
 for(let i=0;i<3;i++)await click('Next step');
 assert(document.querySelector('.client-howto-dock [role=status]').textContent.includes('Evidence and reports'),'Last publication step checks Registers');
 await click('Finish guide');assert(!document.querySelector('.client-howto-dock'),'Finishing closes task guide');
 await click('Follow in the portal');document.querySelector('[aria-label="Close task guide"]').click();await tick();
 assert(document.activeElement.hasAttribute('data-client-help-nav'),'Closing returns focus to help navigation');
 root.render(<App key="other" regional={false} assistant/>);await tick();
 assert(!document.body.textContent.includes('Find an operation on the map'),'Other tenants do not see regional guides');
 assert(document.body.textContent.includes('Ask the AI Assistant for a report'),'Provider preview can see assistant guide');fits();
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: guide search, account permissions, task navigation, persistent steps, focus, completion and responsive layout.';
}
run().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent='FAIL: '+error.message;});
` }, bundle: true, format: 'iife', outfile: join(dir, 'test.js'), jsx: 'automatic', logLevel: 'silent' });
writeFileSync(join(dir, 'app.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/pages/client-mpact.css', 'src/components/mpact-apple-workspace.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
