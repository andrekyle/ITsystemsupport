import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'user-management-'));
await build({ entryPoints: [resolve('scripts/test-admin-profile-cancel-browser.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic',
  define: { 'import.meta.env': '{}' }, loader: { '.svg': 'dataurl' },
  plugins: [{ name: 'test-assets', setup(builder) {
    builder.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-test-worker";', loader: 'js' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="test.css"><style>body{display:block;padding:16px;height:auto;overflow:auto}#result{white-space:pre-wrap}</style></head><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1000, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
