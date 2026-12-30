import { mkdtempSync, copyFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'poe-split-scroll-'));
copyFileSync(resolve('src/styles.css'), join(dir, 'styles.css'));
copyFileSync(resolve('src/pages/poe-layout.css'), join(dir, 'poe-layout.css'));
const rows = Array.from({length: 70}, (_, i) => `<tr><td><div class="poe-item"><span class="t">Completed evidence ${i + 1} — a long unit standard description that must wrap inside the review pane</span></div></td><td class="poe-doc-cell"><div class="poe-doc"><button>View ${i + 1}</button><div class="poe-review-actions"><button>Competent</button><button>Not yet</button></div></div></td></tr>`).join('');
const content = `<div class="body"><main class="content"><div class="content-inner"><section class="poe-page-content"><h2>Evidence</h2><div class="card poe-table-card"><table class="data poe-table"><thead><tr><th>Item</th><th>Evidence</th></tr></thead><tbody>${rows}</tbody></table></div></section></div></main></div>`;
for (const editing of [false, true]) for (const workbook of [false, true]) {
  writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="poe-layout.css"></head><body><div id="root"><div class="app"><header class="header">App header</header>${editing ? `<div class="editing-layout">${content}</div>` : content}</div></div><section class="poe-preview-panel${workbook ? ' workbook-preview' : ''}"><header>PDF preview</header><div id="pdf-scroll" style="flex:1;min-height:0;overflow:auto"><div style="height:5000px">PDF pages</div></div></section><pre id="result"></pre></body></html>`);
  await runBrowserTest(dir, {width: 1875, height: 898}, {beforeCheck: async (page, command) => {
    const initial = await command(page, 'Runtime.evaluate', {expression: `(() => {
      const rail = document.querySelector('.content');
      const box = rail.getBoundingClientRect();
      return {bottom: box.bottom, top: box.top, height: rail.clientHeight, scrollHeight: rail.scrollHeight};
    })()`, returnByValue: true});
    const bounds = initial.result.value;
    if (bounds.bottom > 899 || bounds.height >= bounds.scrollHeight) throw Error('Left evidence pane must be bounded and scrollable: ' + JSON.stringify(bounds));
    await command(page, 'Input.dispatchMouseEvent', {type: 'mouseWheel', x: 150, y: 400, deltaX: 0, deltaY: 550});
    await new Promise(resolve => setTimeout(resolve, 150));
    await command(page, 'Runtime.evaluate', {expression: `(() => {
      try {
        const assert = (ok, message) => {if (!ok) throw Error(message);};
        const rail = document.querySelector('.content');
        const pdf = document.getElementById('pdf-scroll');
        assert(rail.scrollTop > 0, 'Mouse wheel scrolls the left evidence pane');
        assert(pdf.scrollTop === 0, 'Scrolling evidence does not move the PDF');
        const before = rail.scrollTop;
        pdf.scrollTop = 500;
        assert(rail.scrollTop === before, 'Scrolling the PDF does not move the evidence');
        rail.scrollTop = rail.scrollHeight;
        const last = rail.querySelector('tbody tr:last-child button');
        assert(last.getBoundingClientRect().bottom <= rail.getBoundingClientRect().bottom, 'Last evidence row is reachable');
        document.querySelector('.poe-preview-panel').remove();
        assert(getComputedStyle(document.querySelector('.app > :is(.body,.editing-layout)')).flexGrow === '1', 'Closing restores the normal app layout');
        document.body.dataset.result = 'passed';
        document.getElementById('result').textContent = 'PASS: independent left/PDF scrolling, last evidence row reachable, layout restores';
      } catch (error) {document.body.dataset.result = 'failed'; document.getElementById('result').textContent = String(error);}
    })()`});
  }});
}
