import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'discovery-portal-layout-'));
const styles = ['src/styles.css', 'src/pages/client-portal.css', 'src/pages/client-mpact.css', 'src/pages/client-documents.css', 'src/components/mpact-apple-workspace.css', 'src/pages/client-discovery.css', 'src/design-system.css'];
writeFileSync(join(dir, 'app.css'), styles.map(path => readFileSync(path, 'utf8')).join('\n'));
const logo = 'data:image/svg+xml;base64,' + readFileSync('public/discovery/FullLighmode.svg').toString('base64');
const labels = ['Dashboard', 'My account', 'Your cohort', 'B-BBEE compliance', 'Evidence and reports', 'AI Assistant'];
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body>
<main class="client-portal client-discovery-demo client-tab-dashboard"><header class="client-header"><div class="client-brand"><img src="${logo}" alt="Discovery"></div><div class="client-user-menu"><span>Provider administrator</span><button>Sign out</button></div></header>
<nav class="client-side-tabs"><div class="client-sidebar-brand"><div class="client-brand"><img src="${logo}" alt="Discovery"></div></div>${labels.map((label, i) => `<button class="${i === 0 ? 'active' : ''}"><svg class="client-tab-icon" viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>${label}</button>`).join('')}</nav>
<div class="client-content"><div class="client-page-heading"><h1>Discovery evidence hub</h1></div><section class="client-team-dashboard"><header><h2>Team</h2></header><div class="client-team-search-row"><label class="client-team-search"><input placeholder="Search by name or programme"></label><p class="client-team-empty">Your provider has not published any team members yet.</p></div></section><h2>Programme dashboard</h2></div></main><pre id="result"></pre>
<script>(async()=>{try{
const assert=(value,message)=>{if(!value)throw Error(message)};
const portal=document.querySelector('main'),nav=document.querySelector('nav'),header=document.querySelector('header'),content=document.querySelector('.client-content');
const snapshot=()=>[getComputedStyle(header).minHeight,getComputedStyle(header).padding,getComputedStyle(content).padding,getComputedStyle(nav).width,getComputedStyle(nav.querySelector('button')).minHeight];
const discovery=snapshot();portal.classList.replace('client-discovery-demo','client-mpact');const mpact=snapshot();
assert(JSON.stringify(discovery)===JSON.stringify(mpact),'Discovery shares Mpact shell dimensions: '+JSON.stringify({discovery,mpact}));
portal.classList.replace('client-mpact','client-discovery-demo');
assert(getComputedStyle(nav).backgroundColor==='rgb(247, 245, 242)','Discovery has its warm neutral sidebar');
assert(getComputedStyle(nav.querySelector('.active')).color==='rgb(24, 71, 133)','Selected navigation uses Discovery blue');
assert(getComputedStyle(nav.querySelector('.active')).borderInlineStartWidth==='0px','Selected navigation has no side decoration');
assert(document.documentElement.scrollWidth<=innerWidth+1,'No page overflow');
if(innerWidth>760){
assert(nav.getBoundingClientRect().width===220,'Compact desktop sidebar');
assert(header.getBoundingClientRect().height<=60,'Compact top toolbar');
assert(content.getBoundingClientRect().top<=60,'Content starts below compact toolbar');
const img=nav.querySelector('img');await img.decode();const r=img.getBoundingClientRect(),b=nav.getBoundingClientRect();
assert(r.left>=b.left&&r.right<=b.right,'Discovery logo fits sidebar');
}else{assert(getComputedStyle(nav).position!=='fixed','Mobile navigation stays in document flow');}
nav.querySelector('button').focus();await new Promise(resolve=>document.addEventListener('keyup',resolve,{once:true}));assert(getComputedStyle(document.activeElement).outlineStyle==='solid','Keyboard focus is visible');
const login=document.createElement('main');login.className='client-portal client-login-discovery-demo';document.body.append(login);
login.innerHTML='<section class="client-discovery-login-card"><button class="client-primary">Sign in</button></section>';
const signIn=getComputedStyle(login.querySelector('button'));
assert(signIn.backgroundColor==='rgb(237, 23, 54)','Client login keeps its original red Sign in button');
assert(signIn.borderRadius==='999px'&&signIn.minHeight==='48px'&&signIn.fontWeight==='700','Client login keeps its original rounded button dimensions and weight');
const loginStyle=()=>{const s=getComputedStyle(login);return [s.fontFamily,s.fontSize,s.color,s.backgroundImage,s.backgroundColor,s.height,s.getPropertyValue('--client-accent')];};
const originalLogin=loginStyle();login.classList.add('client-discovery-demo');
assert(JSON.stringify(loginStyle())===JSON.stringify(originalLogin),'Workspace styles do not change the original Discovery login');
assert(getComputedStyle(login).backgroundImage.includes('Discovery'),'Discovery login keeps its hero banner');login.remove();
document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: Discovery branding, shared Mpact shell dimensions, responsive layout, contained logo and keyboard focus at '+innerWidth+'px';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)}})();</script></body></html>`);
for (const width of [1400, 768, 390]) await runBrowserTest(dir, { width, height: 900 }, { beforeCheck: async (page, command) => { await command(page, 'Input.dispatchKeyEvent', {type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9}); await command(page, 'Input.dispatchKeyEvent', {type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9}); } });
