import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'learner-guide-upload-'));
await build({ entryPoints: [resolve('scripts/test-learner-guide-upload.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'conversion-fixtures', setup(builder) {
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-test-worker";' }));
    // Exercise the real upload UI, validation, file storage and IndexedDB publication.
    // PDF conversion and download generation have their own document tests.
    builder.onLoad({ filter: /[\\/]unitPdfImport\.ts$/ }, () => ({ contents: `
      export async function importUnitPdf(file, title, progress, readProgress) {
        readProgress?.(1, 1);
        await new Promise(resolve => setTimeout(resolve, 30));
        if (file.name === 'invalid.pdf') throw new Error('The PDF could not be read.');
        progress?.(1, 1);
        return structuredClone(globalThis.guideFixture);
      }
    ` }));
    builder.onLoad({ filter: /[\\/]unitExports\.ts$/ }, () => ({ contents: `
      export async function makeUnitExports() {
        globalThis.exportCalls++;
        if (globalThis.failExports) throw new Error('Download generation failed.');
        return Object.fromEntries(['pdf','pptx','answers'].map(key => [key, new File(['test'], key + '.pdf', {type:'application/pdf'})]));
      }
    ` }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script>');
await runBrowserTest(dir);
