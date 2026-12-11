import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = mkdtempSync(join(tmpdir(), 'qualification-switch-'));
const output = join(dir, 'test.mjs');
await build({ entryPoints: [resolve('scripts/test-qualification-switch.ts')], bundle: true, platform: 'node', format: 'esm', outfile: output });
await import(pathToFileURL(output).href);
