import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const dir = mkdtempSync(join(tmpdir(), 'poe-all-tabs-'));
await build({entryPoints: [resolve('scripts/test-poe-all-tabs-browser.tsx')], bundle: true, outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic', define: {'import.meta.env': '{}'}, plugins: [{name: 'fixture-assets', setup(builder) {
  builder.onResolve({filter: /\?url$/}, args => ({path: args.path, namespace: 'fixture-url'}));
  builder.onLoad({filter: /.*/, namespace: 'fixture-url'}, () => ({contents: 'export default "/pdf.worker.min.mjs";', loader: 'js'}));
}}]});
copyFileSync(resolve('src/styles.css'), join(dir, 'styles.css'));
copyFileSync(resolve('src/design-system.css'), join(dir, 'design-system.css'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
copyFileSync(resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(dir, 'pdf.worker.min.mjs'));
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const asset = path === '/' ? '/index.html' : path;
  try {
    const data = await readFile(join(dir, asset)).catch(() => readFile(join(resolve('public'), asset)));
    response.setHeader('Content-Type', asset.endsWith('.css') ? 'text/css' : /\.m?js$/.test(asset) ? 'text/javascript' : asset.endsWith('.svg') ? 'image/svg+xml' : 'text/html');
    response.end(data);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
try { await runBrowserTest(dir, {width: Number(process.env.POE_VIEWPORT_WIDTH) || 1770, height: 900}, {url: `http://127.0.0.1:${server.address().port}`, timeoutMs: 120000,
  beforeCheck: process.env.POE_SCREENSHOT ? async (page, command) => {
    await command(page, 'Runtime.evaluate', {expression: 'new Promise(resolve => { const check = () => document.body.dataset.result ? resolve(true) : setTimeout(check, 100); check(); })', awaitPromise: true});
    await new Promise(resolve => setTimeout(resolve, 1000));
    const cover = await command(page, 'Runtime.evaluate', {expression: 'document.querySelector(".poe-pdf-page-shell canvas")?.toDataURL("image/png")', returnByValue: true});
    if (cover.result.value) writeFileSync(join(dir, 'cover.png'), Buffer.from(cover.result.value.split(',')[1], 'base64'));
    const screenshot = await command(page, 'Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(dir, 'workspace.png'), Buffer.from(screenshot.data, 'base64'));
    console.log(`Preview artifacts: ${dir}`);
  } : undefined}); }
finally { server.close(); }
