import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'poe-all-tabs-'));
await build({entryPoints: [resolve('scripts/test-poe-all-tabs-browser.tsx')], bundle: true, outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic', define: {'import.meta.env': '{}'}, plugins: [{name: 'fixture-assets', setup(builder) {
  builder.onResolve({filter: /\?url$/}, args => ({path: args.path, namespace: 'fixture-url'}));
  builder.onLoad({filter: /.*/, namespace: 'fixture-url'}, () => ({contents: 'export default "unused-worker";', loader: 'js'}));
}}]});
copyFileSync(resolve('src/styles.css'), join(dir, 'styles.css'));
copyFileSync(resolve('src/design-system.css'), join(dir, 'design-system.css'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="design-system.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, {width: 1770, height: 900});
