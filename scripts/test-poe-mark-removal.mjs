import { build } from "esbuild";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";

const dir = resolve("node_modules/.cache/poe-mark-removal-test");
mkdirSync(dir, { recursive: true });
copyFileSync(resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs"), join(dir, "pdf.worker.mjs"));
mkdirSync(join(dir, "fonts"), {recursive:true});
copyFileSync(resolve("public/fonts/Caveat.ttf"), join(dir, "fonts/Caveat.ttf"));
await build({
  entryPoints: [resolve("scripts/test-poe-mark-removal-browser.tsx")],
  bundle: true, outfile: join(dir, "test.js"), format: "esm", jsx: "automatic",
  define: { "import.meta.env": '{"BASE_URL":"./"}' },
  plugins: [{ name: "fixture-assets", setup(builder) {
    builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: "fixture-url" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture-url" }, () => ({ contents: 'export default "./pdf.worker.mjs";', loader: "js" }));
  } }],
});
writeFileSync(join(dir, "index.html"), '<!doctype html><html><head><style>.poe-preview-panel{position:fixed;inset:0;background:white;overflow:auto}.poe-pdf-page-shell{position:relative;width:600px}.poe-pdf-draw-layer{position:absolute;inset:0;width:100%;height:100%}.poe-pdf-viewer{height:820px;overflow:auto}</style></head><body><div id="fixture"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1280, height: 900 });
