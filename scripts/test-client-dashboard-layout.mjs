import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'client-dashboard-layout-'));
await build({ entryPoints: [resolve('scripts/test-client-dashboard-layout.tsx')], bundle: true, outfile: join(dir, 'test.js'),
  jsx: 'automatic', plugins: [{ name: 'public-assets', setup(b) {
    b.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"><style>body{margin:0}#result{display:none}</style></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
for (const width of [1440, 1024, 768, 375]) {
  await runBrowserTest(dir, { width, height: 900 }, process.argv.includes('--screenshots') ? { beforeCheck: async (page, command) => {
    const status = await command(page, 'Runtime.evaluate', { expression: 'new Promise(resolve=>{const check=()=>document.body.dataset.result?resolve(document.body.dataset.result):setTimeout(check,30);check();})', awaitPromise: true, returnByValue: true });
    if (status.result.value !== 'passed') return;
    for (const scenario of ['empty', 'populated']) {
      await command(page, 'Runtime.evaluate', { expression: `window.previewDashboard('${scenario}')`, awaitPromise: true });
      const screenshot = await command(page, 'Page.captureScreenshot', { format: 'png' });
      writeFileSync(resolve(`artifacts/client-dashboard-${scenario}-${width}.png`), Buffer.from(screenshot.data, 'base64'));
    }
  } } : {});
}
