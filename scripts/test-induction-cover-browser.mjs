import { build } from 'esbuild';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'induction-cover-'));
copyFileSync(resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), join(dir, 'pdf.worker.mjs'));
await build({ entryPoints: [resolve('scripts/test-induction-cover-browser.ts')], bundle: true, outfile: join(dir, 'test.js'),
  plugins: [{ name: 'pdf-worker-url', setup(builder) {
    builder.onResolve({ filter: /pdf\.worker\.min\.mjs\?url$/ }, () => ({ path: 'worker', namespace: 'worker-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'worker-url' }, () => ({ contents: `export default new URL('./pdf.worker.mjs', location.href).href;` }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><pre id="result">Running</pre><script src="test.js"></script>');
await runBrowserTest(dir, { width: 800, height: 600 });
