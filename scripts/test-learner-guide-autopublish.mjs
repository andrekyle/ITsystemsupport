import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'guide-autopublish-'));
await build({ entryPoints: [resolve('scripts/test-learner-guide-autopublish.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'guide-conversion-fixture', setup(builder) {
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-worker";' }));
    builder.onLoad({ filter: /[\\/]unitPdfImport\.ts$/ }, () => ({ contents: `
      export async function importLearnerGuidePdf(file, progress) {
        await new Promise(resolve => setTimeout(resolve, 30));
        if (file.name === 'invalid.pdf') throw new Error('The PDF could not be read.');
        progress?.(1, 1);
        return structuredClone(globalThis.guideFixture);
      }
      export const importUnitPdf = importLearnerGuidePdf;
    ` }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script>');
await runBrowserTest(dir, { width: 1280, height: 800 });
