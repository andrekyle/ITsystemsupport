import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'unit-course-refresh-'));
await build({ entryPoints: [resolve('scripts/test-unit-course-refresh.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' },
  loader: { '.svg': 'dataurl', '.png': 'dataurl', '.ttf': 'dataurl' },
  plugins: [{ name: 'fixture-assets', setup(b) {
    b.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    b.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-worker";', loader: 'js' }));
    b.onResolve({ filter: /^\// }, args => ({ path: resolve('public', args.path.slice(1)) }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script>window.onerror=function(m){document.body.dataset.result="failed";document.getElementById("result").textContent=String(m);};</script><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1440, height: 1000 });
