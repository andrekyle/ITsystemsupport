import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";

const dir = resolve("node_modules/.cache/poe-correction-test");
mkdirSync(dir, { recursive: true });
await build({
  entryPoints: [resolve("scripts/test-poe-correction-workflow-browser.tsx")],
  bundle: true, outfile: join(dir, "test.js"), format: "esm", jsx: "automatic",
  define: { "import.meta.env": "{}" },
  plugins: [{ name: "fixture-assets", setup(builder) {
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: "fixture-url" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture-url" }, () => ({ contents: 'export default "unused-worker";', loader: "js" }));
  } }],
});
writeFileSync(join(dir, "index.html"), '<!doctype html><html><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1280, height: 900 });
