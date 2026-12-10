import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'memo-guide-'));
await build({ entryPoints: [resolve('scripts/test-memo-guide-browser.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' } });
writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script>');
await runBrowserTest(dir);
