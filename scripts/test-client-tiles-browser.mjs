import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'client-tiles-'));
const logos = Object.fromEntries(['/logos/investec.svg', '/logos/mpact-recycling-transparent.svg', '/discovery/FullLighmode.svg', '/logos/honor.svg'].map(path =>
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
 for(const theme of ['light','dark']){
  document.documentElement.dataset.theme=theme;
  const colours=['rgb(48, 55, 73)','rgb(238, 234, 229)','rgb(24, 71, 133)','rgb(17, 17, 17)'];
  tiles.forEach((tile,index)=>{
   assert(getComputedStyle(tile.querySelector('.client-organisation-brand')).backgroundColor===colours[index],'Brand colour belongs behind the logo in '+theme);
   const banner=tile.querySelector('.client-organisation-brand').getBoundingClientRect();
   assert(banner.height>=108 && Math.abs(banner.width/banner.height-2.85)<.05,'Wide image-style banner proportions');
   assert(tile.querySelector('h3').textContent.length>0,'Each organisation has a title');
   assert(tile.querySelector('.client-organisation-description').textContent.includes('Qualifications'),'Description supports multiple qualifications');
   assert(!tile.querySelector('progress'),'Organisation tiles do not show qualification progress');
  });
  const heading=getComputedStyle(tiles[0].querySelector('h3'));
  assert(heading.color===heading.getPropertyValue('--ink').trim() || heading.color!=='rgb(0, 0, 0)', 'Tile heading avoids the forced black evidence-register override');
 }

 assert(tiles.length===4,'Four branded client tiles');
 for(const img of document.querySelectorAll('img')){img.src=${JSON.stringify(logos)}[img.getAttribute('src')];await img.decode();assert(img.naturalWidth>0,'Logo loads');}
 assert(tiles[0].querySelector('button').getAttribute('aria-pressed')==='true','Investec initially selected');
 flushSync(()=>tiles[1].querySelector('button').click());
 assert(tiles[1].querySelector('button').getAttribute('aria-pressed')==='true','Mpact can be managed');
 assert(tiles[0].querySelector('button').getAttribute('aria-pressed')==='false','Only one client selected');
 flushSync(()=>tiles[2].querySelector('button').click());
 assert(tiles[2].querySelector('button').getAttribute('aria-pressed')==='true','Discovery can be selected for management');
 assert(tiles[2].querySelector('a').getAttribute('href')==='/clients/discovery','Discovery portal route');
 assert(tiles[1].querySelector('a').getAttribute('href')==='/clients/mpact','Mpact route preserved');
 assert(document.documentElement.scrollWidth<=innerWidth,'Tiles fit the viewport');
 flushSync(()=>root.render(<ClientOrganisationTiles value="mpact" disabled={true} onChange={()=>{throw Error('Busy selection changed')}}/>));
 assert([...document.querySelectorAll('button')].every(button=>button.disabled),'Busy state prevents changing client');
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: client branding, organisation selection, Discovery management, portal links, responsive layout and busy state.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
` }, bundle: true, jsx: 'automatic', outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' } });
writeFileSync(join(dir, 'app.css'), readFileSync('src/styles.css', 'utf8') + readFileSync('src/pages/evidence-register.css', 'utf8') + readFileSync('src/pages/client-portal.css', 'utf8'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="evidence-register-page"><div class="client-admin-panel"><div id="fixture" style="padding:24px"></div></div></main><pre id="result" style="white-space:pre-wrap"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
