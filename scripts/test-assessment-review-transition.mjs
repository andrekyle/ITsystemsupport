import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'assessment-review-transition-'));
await build({ entryPoints: [resolve('scripts/test-assessment-review-transition.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'review-fixtures', setup(b) {
    b.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
    b.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    b.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-worker";', loader: 'js' }));
    b.onLoad({ filter: /[\\/]authenticatedApiFetch\.ts$/ }, () => ({ contents: 'export const authenticatedApiFetch = (...args) => fetch(...args);', loader: 'js' }));
    b.onLoad({ filter: /[\\/]assessmentGuideImport\.ts$/ }, () => ({ contents: `
      export async function importAssessmentGuidePdf(file, title, progress) {
        progress(1, 1);
        return { title, sourceName: file.name, sourcePageCount: 1, sourceText: 'Network assessment', sections: [] };
      }
    `, loader: 'js' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1100, height: 800 });
