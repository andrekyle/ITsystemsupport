import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'chat-send-'));
writeFileSync(join(dir, 'test.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/components/ClientReportAssistant.css', 'src/design-system.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
const icon = '<svg class="app-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9 5 7 7-7 7"/></svg>';
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body>
<div class="chat-compose"><div class="chat-compose-pill"><textarea aria-label="Message"></textarea><button class="chat-send-button" aria-label="Send">${icon}</button><button disabled class="chat-send-button" aria-label="Send disabled">${icon}</button></div></div>
<div class="client-portal"><div class="client-chat-composer-tools"><button aria-label="Send AI message">${icon}</button><button disabled aria-label="Send AI disabled">${icon}</button></div></div><pre id="result"></pre><script>
const assert=(ok,message)=>{if(!ok)throw Error(message)};
async function run(){for(const theme of ['light','dark']){
 document.documentElement.dataset.theme=theme;await new Promise(resolve=>setTimeout(resolve,80));
 for(const button of document.querySelectorAll('button')){
  const style=getComputedStyle(button);const svg=button.querySelector('svg');
  assert(style.backgroundColor===(button.classList.contains('chat-send-button')?'rgb(0, 128, 105)':'rgb(48, 48, 48)'),theme+' send background must contrast with white icon');
  if(button.classList.contains('chat-send-button')){const rect=button.getBoundingClientRect();assert(rect.width===44&&rect.height===44,'Chat send stays a 44px circle');assert(style.borderRadius==='50%','Chat send stays round');assert(!button.textContent.trim(),'Chat send is icon only');}
  assert(getComputedStyle(svg).color==='rgb(255, 255, 255)',theme+' arrow must be visible');
  assert(button.getBoundingClientRect().width>=36,'Send target cannot collapse');
  assert(svg.getBoundingClientRect().width>=16,'Send arrow keeps its size');
  assert(Number(style.opacity)>=(button.disabled?.5:1),'Send stays visible when disabled');
 }
}document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: chat and client assistant send controls remain visible in light/dark themes, enabled and disabled.';}
run().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=error.message});
</script></body></html>`);
await runBrowserTest(dir, { width: 1280, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
