import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, join, extname } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

// Exercise Vite's real minifier and worker bundler, rather than an esbuild mock.
const fixture = resolve('tmp-media/regional-production');
const output = join(fixture, 'dist');
mkdirSync(fixture, { recursive: true });
writeFileSync(join(fixture, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="app" class="client-portal"></div><pre id="result"></pre><script type="module" src="/fixture.tsx"></script></body></html>');
writeFileSync(join(fixture, 'fixture.tsx'), `
import {createRoot} from 'react-dom/client';
import RegionalOperationsMap from '../../src/components/RegionalOperationsMap';
window.mapErrors=[];
for(const method of ['warn','error']) console[method]=(...args)=>window.mapErrors.push(args.map(arg=>arg instanceof Error?(arg.stack || arg.message):String(arg)).join(' '));
window.addEventListener('error',event=>window.mapErrors.push(event.message));
createRoot(document.getElementById('app')).render(<RegionalOperationsMap documents={[]} documentsReady search="" disabled={false} onOpen={()=>{}} onFolderView={()=>{}}/>);
`);
await build({
  configFile: false, root: fixture, plugins: [react(), {
    name: 'map-diagnostics', enforce: 'pre',
    transform(code, id) {
      if (id.replaceAll('\\', '/').endsWith('/src/components/RegionalOperationsMap.tsx')) {
        return code.replace("vector.getMaplibreMap().once('load',", "window.productionMap = vector.getMaplibreMap(); vector.getMaplibreMap().once('load',");
      }
    },
  }], build: { outDir: output, emptyOutDir: true },
});
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path.includes('..')) { response.writeHead(400).end(); return; }
  try {
    const file = path === '/' ? 'index.html' : path.slice(1);
    response.setHeader('Content-Type', { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[extname(file)] || 'application/octet-stream');
    response.end(readFileSync(join(output, file)));
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
try {
  await runBrowserTest(fixture, { width: 1280, height: 900, deviceScaleFactor: 2 }, {
    webgl: true, url: `http://127.0.0.1:${server.address().port}/`,
    beforeCheck: async (page, command) => {
      const result = await command(page, 'Runtime.evaluate', {
        expression: `new Promise(resolve=>{
          const end=Date.now()+40000;
          const check=()=>{
            const canvas=document.querySelector('.maplibregl-canvas');
            const map=window.productionMap;
            if(canvas && map?.isStyleLoaded() && map?.areTilesLoaded()) return resolve({ok:true,ratio:canvas.width/canvas.clientWidth,errors:window.mapErrors});
            if(Date.now()>end || document.querySelector('.leaflet-tile-pane img')) return resolve({ok:false,errors:window.mapErrors});
            setTimeout(check,200);
          };check();
        })`, awaitPromise: true, returnByValue: true,
      });
      const value = result.result?.value;
      console.log('Production map:', JSON.stringify(value));
      if (!value?.ok || value.ratio < 1.9) throw Error('Production vector map failed: ' + JSON.stringify(value));
      await command(page, 'Runtime.evaluate', { expression: `document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: production Vite map loads vector tiles and renders at device resolution';` });
    },
  });
} finally { server.close(); }
