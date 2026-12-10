import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'upload-timeout-'));
await build({ entryPoints: [resolve('scripts/test-file-upload-timeout-browser.ts')], bundle: true,
  outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'storage-fixture', setup(b) {
    b.onLoad({ filter: /[\\/]supabase\.ts$/ }, () => ({ contents: `
      export const SUPABASE_URL = 'https://storage.example.test';
      export const SUPABASE_ANON_KEY = 'fixture-key';
      export const supabase = {auth:{getSession:()=>globalThis.uploadSession()}};
    ` }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><pre id="result">Running</pre><script src="test.js"></script>');
await runBrowserTest(dir);
