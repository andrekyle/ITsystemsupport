import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'client-tiles-'));
const logos = Object.fromEntries(['/logos/investec.svg', '/logos/mpact.svg', '/discovery/FullLighmode.svg'].map(path =>
  [path, 'data:image/svg+xml;base64,' + readFileSync(resolve('public' + path)).toString('base64')]));
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {ClientOrganisationTiles} from './src/components/ClientOrganisationTiles';
function Fixture(){const [value,setValue]=useState('investec');return <ClientOrganisationTiles value={value} disabled={false} onChange={setValue}/>}
const root=createRoot(document.getElementById('fixture'));
const assert=(value,message)=>{if(!value)throw Error(message)};
async function test(){
 flushSync(()=>root.render(<Fixture/>));
 const tiles=[...document.querySelectorAll('.client-organisation-tile')];
 assert(tiles.length===3,'Three branded client tiles');
 for(const img of document.querySelectorAll('img')){img.src=${JSON.stringify(logos)}[img.getAttribute('src')];await img.decode();assert(img.naturalWidth>0,'Logo loads');}
 assert(tiles[0].querySelector('button').getAttribute('aria-pressed')==='true','Investec initially selected');
 flushSync(()=>tiles[1].querySelector('button').click());
 assert(tiles[1].querySelector('button').getAttribute('aria-pressed')==='true','Mpact can be managed');
 assert(tiles[0].querySelector('button').getAttribute('aria-pressed')==='false','Only one client selected');
 assert(!tiles[2].querySelector('button'),'Demo cannot change the managed organisation');
 assert(tiles[2].querySelector('a').getAttribute('href')==='/clients/discovery-demo','Demo route preserved');
 assert(tiles[1].querySelector('a').getAttribute('href')==='/clients/mpact','Mpact route preserved');
 assert(document.documentElement.scrollWidth<=innerWidth,'Tiles fit the viewport');
 flushSync(()=>root.render(<ClientOrganisationTiles value="mpact" disabled={true} onChange={()=>{throw Error('Busy selection changed')}}/>));
 assert([...document.querySelectorAll('button')].every(button=>button.disabled),'Busy state prevents changing client');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: client branding, organisation selection, demo isolation, portal links, responsive layout and busy state.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
` }, bundle: true, jsx: 'automatic', outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' } });
writeFileSync(join(dir, 'app.css'), readFileSync('src/styles.css'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture" style="padding:24px"></div><pre id="result" style="white-space:pre-wrap"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
