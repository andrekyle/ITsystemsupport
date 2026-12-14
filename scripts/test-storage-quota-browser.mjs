import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'storage-quota-'));
await build({ entryPoints: [resolve('scripts/test-storage-quota-browser.ts')], bundle: true,
  outfile: join(dir, 'test.js'), format: 'esm', define: { 'import.meta.env': '{}' } });
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1000, height: 700 });
