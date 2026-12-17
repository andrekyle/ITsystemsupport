import { build } from 'esbuild';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'qualification-tiles-'));
const bannerDir = resolve('public/figures/qualifications');
const banners = Object.fromEntries(readdirSync(bannerDir).filter(name => name.endsWith('.webp')).map(name =>
  [`/figures/qualifications/${name}`, `data:image/webp;base64,${readFileSync(join(bannerDir, name)).toString('base64')}`]));
await build({
  entryPoints: [resolve('scripts/test-qualification-tiles-browser.tsx')], bundle: true,
  outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic',
  define: { 'import.meta.env': '{}', BANNERS: JSON.stringify(banners) }, loader: { '.svg': 'dataurl' },
  plugins: [{ name: 'test-assets', setup(builder) {
    builder.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'test-url' }));
    builder.onLoad({ filter: /.*/, namespace: 'test-url' }, () => ({ contents: 'export default "unused-test-worker";', loader: 'js' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"><style>body{display:block;padding:16px;height:auto;overflow:auto}#result{white-space:pre-wrap}</style></head><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 1000 });
await runBrowserTest(dir, { width: 390, height: 844 });
