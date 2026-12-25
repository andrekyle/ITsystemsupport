import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";
const dir = mkdtempSync(join(tmpdir(), "pack-upload-help-"));
await build({ entryPoints: [resolve("scripts/test-pack-upload-help-browser.tsx")], bundle: true, outfile: join(dir, "test.js"), jsx: "automatic", loader: { ".svg": "dataurl", ".png": "dataurl", ".ttf": "dataurl" }, plugins: [{ name: "public-assets", setup(builder) { builder.onResolve({ filter: /^\// }, args => ({ path: resolve("public", args.path.slice(1)) })); } }] });
writeFileSync(join(dir, "index.html"), '<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script></body></html>');
for (const width of [1280, 390]) {
  console.log(`${width}px`);
  await runBrowserTest(dir, { width, height: 800 });
  if (process.exitCode) break;
}
