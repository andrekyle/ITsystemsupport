import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'client-viewer-'));
const output = resolve('tmp-media/client-viewer');
mkdirSync(output, { recursive: true });
writeFileSync(join(dir, 'app.css'), ['src/styles.css', 'src/pages/client-portal.css', 'src/pages/client-mpact.css','src/components/mpact-apple-workspace.css', 'src/pages/client-documents.css', 'src/design-system.css'].map(p => readFileSync(p, 'utf8')).join('\n'));
writeFileSync(join(dir, 'index.html'), `<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body style="margin:0">
<main class="client-portal client-mpact client-tab-documents">
<header class="client-header"><div class="client-user-menu"><span>Provider administrator</span><button>Sign out</button></div></header>
<nav class="client-side-tabs"><button aria-label="Dashboard"><svg class="client-tab-icon" width="18" height="18"></svg>Dashboard</button></nav>
<div class="client-content"><div class="client-main-panels"><section class="client-panel client-evidence-panel"><div class="client-doc-heading"><h2>Evidence and reports</h2></div><ul class="client-documents"><li><div><strong>Lucky Nkuna - Qualifications - Lucky Nkuna-HQ_26123722.pdf</strong><small>Evidence · Lucky Nkuna-HQ_26123722.pdf · 580 KB</small></div></li></ul></section></div></div>
<aside class="client-document-viewer" aria-label="Document viewer"><header><strong>Lucky Nkuna - Qualifications - Lucky Nkuna-HQ_26123722.pdf</strong><button type="button">Close</button></header><iframe title="Document preview" srcdoc="<body style='margin:0;background:#e5e5e8'><div style='margin:24px auto;width:80%;height:1100px;background:white'></div></body>"></iframe></aside>
</main><pre id="result" style="display:none"></pre><script>
document.querySelector('.client-document-viewer button').onclick=()=>document.querySelector('.client-document-viewer').remove();
document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: document viewer layout';
</script></body></html>`);
for (const width of [1400, 390]) for (const theme of ['light', 'dark']) {
  await runBrowserTest(dir, { width, height: 900 }, { beforeCheck: async (page, command) => {
    const evaluate = async expression => {
      const result = await command(page, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    await evaluate(`document.documentElement.dataset.theme='${theme}'`);
    await evaluate(`new Promise(r=>setTimeout(r,100))`);
    await evaluate(`(()=>{
      const assert=(v,m)=>{if(!v)throw Error(m)};
      const viewer=document.querySelector('.client-document-viewer').getBoundingClientRect();
      const header=document.querySelector('.client-document-viewer header').getBoundingClientRect();
      const frame=document.querySelector('iframe').getBoundingClientRect();
      const close=document.querySelector('.client-document-viewer button').getBoundingClientRect();
      assert(document.documentElement.scrollWidth<=innerWidth,'Page overflow');
      assert(Math.abs(viewer.bottom-innerHeight)<1,'Viewer fills height');
      assert(Math.abs(frame.top-header.bottom)<1&&Math.abs(frame.bottom-innerHeight)<1,'Frame fills space below toolbar');
      assert(close.right<=viewer.right&&close.left>=viewer.left,'Close stays visible');
      if(innerWidth>=1100){const account=document.querySelector('.client-header').getBoundingClientRect();assert(account.right<=viewer.left+1,'Account header overlaps viewer');assert(Math.abs(account.height-header.height)<1,'Toolbar heights differ: '+account.height+' / '+header.height);assert(Math.abs(account.bottom-header.bottom)<.5,'Toolbar divider lines do not align');}
      else assert(viewer.left===0&&Math.abs(viewer.width-innerWidth)<1,'Compact viewer must fill screen');
    })()`);
    const screenshot = await command(page, 'Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(output, `${width}-${theme}.png`), Buffer.from(screenshot.data, 'base64'));
    await evaluate(`document.querySelector('.client-document-viewer button').click(); if(document.querySelector('.client-document-viewer'))throw Error('Close did not dismiss viewer');`);
  } });
}
