import { build } from "esbuild";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const dir = resolve("node_modules/.cache/logbook-pdf-test");
mkdirSync(dir, {recursive: true});
copyFileSync(resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs"), join(dir, "pdf.worker.mjs"));
copyFileSync(resolve("src/styles.css"), join(dir, "styles.css"));
await build({entryPoints: [resolve("scripts/test-logbook-pdf-browser.tsx")], bundle: true,
  outfile: join(dir, "test.js"), format: "esm", jsx: "automatic", loader: {".svg": "dataurl", ".png": "dataurl", ".ttf": "dataurl"},
  define: {"import.meta.env": '{"BASE_URL":"./"}'},
  plugins: [{name: "fixture-assets", setup(builder) {
    builder.onResolve({filter: /\?url$/}, args => ({path: args.path, namespace: "fixture-url"}));
    builder.onLoad({filter: /.*/, namespace: "fixture-url"}, () => ({contents: 'export default "./pdf.worker.mjs";', loader: "js"}));
    builder.onResolve({filter: /^\//}, args => ({path: resolve("public", args.path.slice(1))}));
  }}]});
writeFileSync(join(dir, "index.html"), '<!doctype html><html><head><link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture" class="content"></div><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
const server = createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/workbook-cover.png") {
    const chunks = []; for await (const chunk of request) chunks.push(chunk);
    writeFileSync(join(dir, "workbook-cover.png"), Buffer.concat(chunks)); response.end(); return;
  }
  const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  if (path.includes("..")) { response.writeHead(400).end(); return; }
  const name = path === "/" ? "index.html" : path.slice(1);
  try {
    let data;
    try { data = await readFile(join(dir, name)); }
    catch { data = await readFile(resolve("public", name)); }
    const extension = name.split(".").at(-1);
    response.setHeader("Content-Type", ({html:"text/html",css:"text/css",js:"text/javascript",mjs:"text/javascript",svg:"image/svg+xml",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg"})[extension] ?? "application/octet-stream");
    response.end(data);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
try {
  await runBrowserTest(dir, {width: 1280, height: 900}, {url: `http://127.0.0.1:${server.address().port}/`, timeoutMs: 180000});
} finally { server.close(); }
