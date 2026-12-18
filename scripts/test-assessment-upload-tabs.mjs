import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'assessment-upload-tabs-'));
await build({ entryPoints: [resolve('scripts/test-assessment-upload-tabs.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), jsx: 'automatic', define: { 'import.meta.env': '{}' },
  loader: { '.svg': 'dataurl', '.png': 'dataurl', '.ttf': 'dataurl' },
  plugins: [{ name: 'fixture-assets', setup(b) {
    b.onLoad({filter: /[\\/]supabase\.ts$/}, () => ({contents: readFileSync('scripts/content-database-fixture.js','utf8'), loader:'js'}));
    b.onLoad({filter: /[\\/]files\.ts$/}, args => ({contents: readFileSync(args.path,'utf8').replace(/if \(supabase\) \{\s+const path/, 'if (supabase) return {...meta, path: "fixture/cloud/"+file.name};\n  if (supabase) {\n    const path'), loader:'ts'}));
    b.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    b.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-worker";', loader: 'js' }));
    b.onResolve({ filter: /^\// }, args => ({ path: resolve('public', args.path.slice(1)) }));
    b.onLoad({ filter: /[\\/]authenticatedApiFetch\.ts$/ }, () => ({ contents: 'export const authenticatedApiFetch = (...args) => fetch(...args);', loader: 'js' }));
    b.onLoad({ filter: /[\\/]assessmentGuideImport\.ts$/ }, () => ({ contents: `
      export async function importAssessmentGuidePdf(file, title, progress) {
        if (globalThis.failAssessmentReadOnce) { globalThis.failAssessmentReadOnce = false; throw new Error('Cloud session could not be restored. Retry the upload.'); }
        globalThis.conversionCalls = (globalThis.conversionCalls || 0) + 1;
        progress(1, 2);
        await new Promise(resolve => { globalThis.finishConversion = resolve; });
        progress(2, 2);
        return { title, sourceName: file.name, sourcePageCount: 2, sourceText: 'Source workbook', sections: [1,2].map(number=>({id:'page-'+number,title:'Page '+number,blocks:[{kind:'page',number}]})) };
      }
    ` }));
    b.onLoad({ filter: /[\\/]unitExports\.ts$/ }, () => ({ contents: 'export async function makeUnitExports(){throw new Error("Assessment publishing must not generate unrelated course exports")}' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script>window.onerror=function(m){document.body.dataset.result="failed";document.getElementById("result").textContent=String(m);};</script><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1440, height: 1000 });
