import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'qualification-admin-'));
await build({
  entryPoints: [resolve('scripts/test-qualification-admin-browser.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic',
  external: ['/chat-wallpaper-*.svg', '/discovery/*', '/fonts/*'],
  loader: { '.svg': 'dataurl' }, define: { 'import.meta.env': '{}' },
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1200, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
