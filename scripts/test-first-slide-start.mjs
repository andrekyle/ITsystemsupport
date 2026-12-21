import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'first-slide-start-'));
await build({ entryPoints: [resolve('scripts/test-first-slide-start-browser.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'worker-url', setup(builder) {
    builder.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-test-worker";', loader: 'js' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
