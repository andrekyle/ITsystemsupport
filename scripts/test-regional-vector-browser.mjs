import { build } from 'esbuild';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'regional-vector-'));
const output = resolve('tmp-media/regional-vector');
mkdirSync(output, { recursive: true });
await build({
  stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
    import {createRoot} from 'react-dom/client';
    import RegionalOperationsMap from './src/components/RegionalOperationsMap';
    window.mapErrors=[];
    console.warn=(...args)=>window.mapErrors.push(args.map(arg=>arg instanceof Error?arg.message:String(arg)).join(' '));
    createRoot(document.getElementById('app')).render(<RegionalOperationsMap documents={[]} documentsReady search="" disabled={false} onOpen={()=>{}} onFolderView={()=>{}}/>);
  ` },
  bundle: true, jsx: 'automatic', outfile: join(dir, 'test.js'),
  loader: { '.png': 'dataurl' }, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'map-worker', setup(b) {
    b.onResolve({ filter: /maplibre-gl-worker\.mjs\?worker&url$/ }, () => ({ path: resolve('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'), namespace: 'worker-file' }));
    b.onLoad({ filter: /.*/, namespace: 'worker-file' }, args => ({ contents: readFileSync(args.path), loader: 'file' }));
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><div class="client-portal" id="app"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
const server = createServer((request, response) => {
  const filename = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!/^[\w.-]+$/.test(filename)) { response.writeHead(404).end(); return; }
  try {
    response.setHeader('Content-Type', filename.endsWith('.mjs') || filename.endsWith('.js') ? 'text/javascript' : filename.endsWith('.css') ? 'text/css' : 'text/html');
    response.end(readFileSync(join(dir, filename)));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
await runBrowserTest(dir, { width: 1280, height: 1000, deviceScaleFactor: 2 }, {
  webgl: true,
  url: `http://127.0.0.1:${server.address().port}/`,
  beforeCheck: async (page, command) => {
    const result = await command(page, 'Runtime.evaluate', {
      expression: `new Promise(resolve=>{
        const end=Date.now()+30000;
        const check=()=>{
          const canvas=document.querySelector('.maplibregl-canvas');
          if(canvas&&canvas.width>0) return setTimeout(()=>resolve({ok:!!document.querySelector('.maplibregl-canvas'), zoom:document.querySelectorAll('.leaflet-control-zoom a').length, ratio:canvas.width/canvas.clientWidth, errors:window.mapErrors}),5000);
          if(Date.now()>end) return resolve({ok:false, errors:window.mapErrors});
          setTimeout(check,100);
        };check();
      })`, awaitPromise: true, returnByValue: true,
    });
    const value = result.result?.value;
    if (!value?.ok || value.zoom !== 2 || value.ratio < 1.9) throw Error(`Vector map failed: ${JSON.stringify(value)}`);
    const screenshot = await command(page, 'Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(output, 'map.png'), Buffer.from(screenshot.data, 'base64'));
    await command(page, 'Runtime.evaluate', { expression: `document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: vector map canvas, high-density rendering and zoom controls';` });
  },
});
} finally {
  server.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
