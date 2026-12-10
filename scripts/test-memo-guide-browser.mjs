import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'memo-guide-'));
await build({ entryPoints: [resolve('scripts/test-memo-guide-browser.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'pdf-text-fixture', setup(b) {
    b.onLoad({ filter: /[\\/]unitSourceImport\.ts$/ }, () => ({ contents: `
      export async function importUnitSource(file) {
        if (file.name === 'scan.pdf') throw new Error('No readable text');
        return 'FORMATIVE MEMO: Question 1. Mediation uses an independent facilitator. (4)';
      }
    ` }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script>');
await runBrowserTest(dir);
