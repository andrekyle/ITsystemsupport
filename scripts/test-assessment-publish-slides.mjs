import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'assessment-publish-slides-'));
await build({ entryPoints: [resolve('scripts/test-assessment-publish-slides.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'publish-fixtures', setup(b) {
    b.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
    b.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    b.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-worker";', loader: 'js' }));
    b.onLoad({ filter: /[\\/]supabase\.ts$/ }, () => ({ contents: readFileSync('scripts/content-database-fixture.js', 'utf8'), loader: 'js' }));
    b.onLoad({ filter: /[\\/]authenticatedApiFetch\.ts$/ }, () => ({ contents: 'export const authenticatedApiFetch = (...args) => fetch(...args);', loader: 'js' }));
    b.onLoad({ filter: /[\\/]files\.ts$/ }, args => ({ contents: readFileSync(args.path, 'utf8').replace(/if \(supabase\) \{\s+const path/, 'if (supabase) return {...meta, path: "fixture/cloud/"+file.name};\n  if (supabase) {\n    const path'), loader: 'ts' }));
    b.onLoad({ filter: /[\\/]assessmentGuideImport\.ts$/ }, () => ({ contents: 'export async function importAssessmentGuidePdf(file,title,progress){progress(1,1);return {title,sourceName:file.name,sourcePageCount:1,sourceText:"Assessment",sections:[{id:"p1",title:"Page 1",blocks:[{kind:"page",number:1}]}]};}', loader: 'js' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body><div id="page"></div><div id="uploader"></div><pre id="result"></pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
