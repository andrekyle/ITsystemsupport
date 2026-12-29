import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'saved-answer-layout-'));
writeFileSync(join(dir, 'style.css'), readFileSync('src/styles.css', 'utf8'));
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="style.css"><style>body{display:block;margin:0;padding:20px;height:auto;box-sizing:border-box}.fixture{container-type:inline-size;max-width:1400px}#result{white-space:pre-wrap}</style></head><body><main class="fixture">
${[['Saved assessment instrument', 8], ['Saved lesson quizzes', 195], ['Saved assessment instrument with a longer qualification title', 1000]].map(([label, count]) => `<details class="exercise-answers"><summary class="attempt-row acad saved-answer-summary"><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18H5zM8 7h8" fill="none" stroke="currentColor"/></svg><span class="sc">${label}</span><span class="chip done">${count} answers</span></summary><p>Saved responses</p></details>`).join('')}
</main><pre id="result"></pre><script>
requestAnimationFrame(()=>requestAnimationFrame(()=>{try{
 for(const chip of document.querySelectorAll('.saved-answer-summary > .chip')){
  const range=document.createRange();range.selectNodeContents(chip);
  if(range.getClientRects().length!==1)throw Error('Answer count must stay on one line');
  const badge=chip.getBoundingClientRect(),row=chip.closest('summary').getBoundingClientRect(),title=chip.previousElementSibling.getBoundingClientRect();
  if(badge.right>row.right+1||badge.left<title.right-1)throw Error('Answer count overlaps its title or exceeds its row');
 }
 if(document.documentElement.scrollWidth>innerWidth)throw Error('Page overflows viewport');
 const summary=document.querySelector('summary');summary.click();if(!summary.parentElement.open)throw Error('Saved responses cannot expand');summary.click();
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: saved-answer counts stay on one line, titles wrap without overlap, and details expand at '+innerWidth+'px';
}catch(error){document.body.dataset.result='failed';document.getElementById('result').textContent=error.message;}}));
</script></body></html>`);
for (const width of [390, 850, 1530]) {
  await runBrowserTest(dir, { width, height: 700 }, { beforeCheck: async (page, command) => {
    await new Promise(resolve => setTimeout(resolve, 200));
    const shot = await command(page, 'Page.captureScreenshot', { format: 'png' });
    writeFileSync(resolve(`artifacts/saved-answer-layout-${width}.png`), Buffer.from(shot.data, 'base64'));
  } });
  if (process.exitCode) break;
}
