import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'unit-card-geometry-'));
await build({ entryPoints: [resolve('scripts/test-unit-card-geometry.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' } });
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
writeFileSync(join(dir, 'index.html'), `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style>
  <div id="fixture" style="padding:24px"></div><pre id="result">Running</pre><script src="test.js"></script>`);
for (const width of [1440, 900, 390]) await runBrowserTest(dir, { width, height: 900 });
