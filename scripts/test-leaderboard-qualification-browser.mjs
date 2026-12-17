import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'leaderboard-qualification-'));
await build({
  entryPoints: [resolve('scripts/test-leaderboard-qualification-browser.tsx')],
  bundle: true, outfile: join(dir, 'test.js'), format: 'esm', jsx: 'automatic',
  define: { 'import.meta.env': '{}' }, loader: { '.svg': 'dataurl' },
  plugins: [{ name: 'cloud-leaderboard-fixture', setup(builder) {
    // Exercise the cloud rendering path with a roster spanning qualifications.
    builder.onResolve({ filter: /^\.\.\/lib\/(supabase|directory)$/ }, args => {
      if (!args.importer.replaceAll('\\', '/').endsWith('/pages/Community.tsx')) return;
      return { path: args.path.endsWith('/supabase') ? 'cloud' : 'scores', namespace: 'fixture' };
    });
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
      contents: args.path === 'cloud'
        ? 'export const cloudEnabled = true;'
        : 'export async function fetchCohortLeaderboard() { return window.leaderboardFixture; }',
      loader: 'js',
    }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1200, height: 900 });
