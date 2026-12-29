import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'chat-send-'));
writeFileSync(join(dir, 'test.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/components/ClientReportAssistant.css', 'src/design-system.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
const icon = '<svg class="app-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9 5 7 7-7 7"/></svg>';
const sendIcon = readFileSync('src/pages/Chat.tsx', 'utf8').match(/<svg width="22" height="22"[\s\S]*?<\/svg>/)[0];
const smile = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="9"/><path d="M8 14c2 3 6 3 8 0M8 9h1m6 0h1"/></svg>';
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"><style>.app{display:block;width:100%;height:auto}.chat-layout{display:block;height:auto}.chat-main{width:calc(100% - 24px);margin:0 12px}</style></head><body><div class="app"><button class="ai-fab" style="display:none" aria-label="Assistant"></button><div class="chat-layout has-open"><section class="chat-main card">
<div class="chat-compose"><div class="chat-compose-pill"><div class="chat-emoji-wrap"><button class="chat-emoji-btn" aria-label="Insert an emoji">${smile}</button></div><textarea rows="1" aria-label="Message" placeholder="Type a message"></textarea><button class="chat-send-button" aria-label="Send">${sendIcon}</button></div></div>
<div class="chat-compose"><div class="chat-compose-pill"><textarea rows="1" aria-label="Disabled message" placeholder="Type a message" disabled></textarea><button disabled class="chat-send-button" aria-label="Send disabled">${sendIcon}</button></div></div>
</section></div><div class="client-portal"><div class="client-chat-composer-tools"><button aria-label="Send AI message">${icon}</button><button disabled aria-label="Send AI disabled">${icon}</button></div></div></div><pre id="result"></pre><script>
const assert=(ok,message)=>{if(!ok)throw Error(message)};
async function run(){for(const theme of ['light','dark']){
 document.documentElement.dataset.theme=theme;await new Promise(resolve=>setTimeout(resolve,80));
 for(const button of document.querySelectorAll('button[aria-label^="Send"]')){
  const style=getComputedStyle(button);const svg=button.querySelector('svg');
  assert(style.backgroundColor===(button.classList.contains('chat-send-button')?'rgb(0, 132, 255)':'rgb(48, 48, 48)'),theme+' send background must contrast with white icon');
  if(button.classList.contains('chat-send-button')){const rect=button.getBoundingClientRect();assert(rect.width===28&&rect.height===28,'Chat send stays a compact 28px circle');assert(style.borderRadius==='50%','Chat send stays round');assert(!button.textContent.trim(),'Chat send is icon only');assert(style.opacity==='1'&&style.filter==='none','Chat send keeps its full blue colour when disabled');}
  assert(getComputedStyle(svg).color==='rgb(255, 255, 255)',theme+' arrow must be visible');
  assert(button.getBoundingClientRect().width>=(button.classList.contains('chat-send-button')?28:32),'Send target cannot collapse');
  assert(svg.getBoundingClientRect().width>=16,'Send arrow keeps its size');
  assert(Number(style.opacity)>=(button.disabled?.5:1),'Send stays visible when disabled');
 }
for(const pill of document.querySelectorAll('.chat-compose-pill')){assert(pill.getBoundingClientRect().height<=40,'Single-line message bar stays compact');assert(pill.scrollWidth<=pill.clientWidth,'Composer controls fit without clipping');const box=pill.getBoundingClientRect(),parent=pill.closest('.chat-main').getBoundingClientRect();assert(Math.abs((box.left+box.right)-(parent.left+parent.right))<=2,'Message bar is horizontally centered in its chat box with the assistant present');}
}document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: chat and client assistant send controls remain visible in light/dark themes, enabled and disabled.';}
run().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=error.message});
</script></body></html>`);
await runBrowserTest(dir, { width: 1280, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
