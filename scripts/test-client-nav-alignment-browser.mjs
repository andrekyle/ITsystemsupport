import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'client-nav-alignment-'));
writeFileSync(join(dir, 'app.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/pages/client-mpact.css', 'src/design-system.css'].map(path => readFileSync(path, 'utf8')).join('\n'));
const logo = 'data:image/svg+xml;base64,' + readFileSync('public/logos/mpact.svg').toString('base64');
const labels = ['Dashboard', 'My account', 'Your cohort', 'B-BBEE compliance', 'Evidence and reports', 'Regional learner documents', 'AI Assistant'];
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><main class="client-portal client-mpact"><header class="client-header"><div>Client account</div></header><nav class="client-side-tabs"><div class="client-sidebar-brand"><div class="client-brand"><img src="${logo}" alt="Mpact"></div></div>${labels.map((label, index) => `<button class="${index === 5 ? 'active' : ''}"><svg class="app-icon client-tab-icon" width="18" height="18" viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>${index === 5 ? '<span class="client-tab-label">' + label + '</span>' : label}</button>`).join('')}</nav><div class="client-content" style="min-height:2400px"><p id="scroll-marker">Main page content</p></div></main><pre id="result"></pre><script>
(async () => { try {
 const buttons = [...document.querySelectorAll('button')];
 const icons = buttons.map(button => button.querySelector('svg').getBoundingClientRect());
 const textBounds = buttons.map(button => { const range = document.createRange(); range.selectNodeContents(button.lastChild); return range.getBoundingClientRect(); });
 if (innerWidth > 760 && !icons.every(icon => Math.abs(icon.left - icons[0].left) < 1)) throw Error('Menu icons have different left positions');
 if (innerWidth > 760 && !textBounds.every(rect => Math.abs(rect.left - textBounds[0].left) < 1)) throw Error('Menu labels have different left positions');
 if (!icons.every(icon => icon.width === 18)) throw Error('Menu icon widths differ');
 if(innerWidth>760){
  await document.querySelector('.client-brand img').decode();
  const banner=document.querySelector('.client-sidebar-brand').getBoundingClientRect();
  const img=document.querySelector('.client-brand img').getBoundingClientRect();
  if(img.left<banner.left||img.right>banner.right||img.top<banner.top||img.bottom>banner.bottom)throw Error('Logo overflows its banner');
  const sidebar=document.querySelector('.client-side-tabs');
  const header=document.querySelector('.client-header');
  if(getComputedStyle(document.querySelector('.client-sidebar-brand')).backgroundColor!==getComputedStyle(header).backgroundColor)throw Error('Logo banner and header colours differ');
  const headerBefore=header.getBoundingClientRect().top;
  const before=sidebar.getBoundingClientRect().top;
  const contentBefore=document.getElementById('scroll-marker').getBoundingClientRect().top;
  window.scrollTo(0,500); await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(window.scrollY<100)throw Error('Main page did not scroll');
  if(Math.abs(sidebar.getBoundingClientRect().top-before)>1)throw Error('Sidebar moves with page');
  if(document.getElementById('scroll-marker').getBoundingClientRect().top>=contentBefore)throw Error('Main content stays still');
  if(Math.abs(header.getBoundingClientRect().top-(headerBefore-window.scrollY))>1)throw Error('Right header does not scroll with the page');
 }
 document.body.dataset.result = 'passed';
 document.getElementById('result').textContent = 'PASS: aligned navigation, contained logo, matching banner colours, fixed sidebar and scrolling right header at ' + innerWidth + 'px';
} catch(error) { document.body.dataset.result = 'failed'; document.getElementById('result').textContent = String(error); }
})();</script></body></html>`);
for (const width of [1400, 390]) await runBrowserTest(dir, { width, height: 900 });
