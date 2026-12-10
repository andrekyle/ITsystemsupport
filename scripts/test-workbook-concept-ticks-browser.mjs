import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";

const dir = mkdtempSync(join(tmpdir(), "workbook-concept-ticks-"));
try {
  await build({
    entryPoints: [resolve(process.argv[2] ?? "scripts\\test-workbook-concept-ticks-browser.tsx")],
    bundle: true, outfile: join(dir, "test.js"), jsx: "automatic",
    define: { "import.meta.env": "{}" },
    plugins: [{
      name: "worker-url",
      setup(builder) {
        builder.onResolve({ filter: /^\// }, args => args.kind === "url-token" ? { path: args.path, external: true } : undefined);
        builder.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: "test-url" }));
        builder.onLoad({ filter: /.*/, namespace: "test-url" }, () => ({ contents: 'export default "unused-test-worker";', loader: "js" }));
      },
    }],
  });
  writeFileSync(join(dir, "index.html"), '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script></body></html>');
  await runBrowserTest(dir, { width: 1280, height: 900 });
  await runBrowserTest(dir, { width: 390, height: 844 });
} finally {
  const cleanupTarget = resolve(dir);
  if (dirname(cleanupTarget) !== resolve(tmpdir()) || !basename(cleanupTarget).startsWith("workbook-concept-ticks-")) throw new Error("Unexpected browser-test cleanup path");
  rmSync(cleanupTarget, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
