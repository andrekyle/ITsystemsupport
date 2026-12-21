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
function Fixture(){const [value,setValue]=useState('investec');const [portal,setPortal]=useState('investec');return <ClientOrganisationTiles value={value} selectedPortal={portal} disabled={false} statistics={{investec:{learners:24,accounts:0,documents:9},mpact:{learners:18,accounts:2,documents:12},discovery:{learners:null,accounts:null,documents:null}}} onChange={(id,route)=>{setValue(id);setPortal(route)}}/>}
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
   assert(tile.querySelector('.client-organisation-brand').getBoundingClientRect().height===112,'All logo bars have the same compact height');
  });
 }

 assert(tiles.length===4,'Four branded client tiles');
 assert(!document.querySelector('.client-organisation-stats'),'Reference cards show only logos and actions');
 assert(document.querySelectorAll('.client-organisation-selected').length===1,'One selected badge');
 const fixture=document.getElementById('fixture');
 for(const sidebarWidth of [0,260]){
  fixture.style.marginLeft=innerWidth>600?sidebarWidth+'px':'0';
  const bounds=tiles.map(tile=>tile.getBoundingClientRect());
  if(innerWidth>1000){
   assert(bounds.every(rect=>Math.abs(rect.top-bounds[0].top)<1),'Four compact clients in the first row');
   assert(getComputedStyle(tiles[0]).borderColor===getComputedStyle(tiles[1]).borderColor,'Selection uses the neutral tile border');
  }else if(innerWidth<=600){
   assert(bounds.every((rect,index)=>index===0||rect.top>bounds[index-1].bottom),'Cards stack on mobile');
  }
  for(const tile of tiles){
   assert(tile.querySelector('button').textContent.trim()==='Manage client','Manage action label');
   assert(tile.querySelector('a').textContent.trim()==='Open portal','Portal action label');
   for(const action of tile.querySelectorAll('.btn'))assert(action.scrollWidth<=action.clientWidth+1,'Actions fit with sidebar width '+sidebarWidth);
  }
 }
 fixture.style.marginLeft='0';
 for(const img of document.querySelectorAll('img')){img.src=${JSON.stringify(logos)}[img.getAttribute('src')];await img.decode();assert(img.naturalWidth>0,'Logo loads');}
 assert(tiles[0].querySelector('button').getAttribute('aria-pressed')==='true','Investec initially selected');
 flushSync(()=>tiles[1].querySelector('button').click());
 assert(tiles[1].querySelector('button').getAttribute('aria-pressed')==='true','Mpact can be managed');
 assert(tiles[0].querySelector('button').getAttribute('aria-pressed')==='false','Only one client selected');
 flushSync(()=>tiles[2].querySelector('button').click());
 assert(tiles[2].querySelector('button').getAttribute('aria-pressed')==='true','Discovery can be selected for management');
 assert(tiles[2].querySelector('a').getAttribute('href')==='/clients/discovery','Discovery portal route');
 assert(tiles[1].querySelector('a').getAttribute('href')==='/clients/mpact','Mpact route preserved');
 flushSync(()=>tiles[3].querySelector('button').click());
 assert(tiles[3].querySelector('button').getAttribute('aria-pressed')==='true','HONOR can be selected');
 assert(tiles[1].querySelector('button').getAttribute('aria-pressed')==='false','Mpact is not selected together with HONOR');
 assert(document.querySelectorAll('.is-selected').length===1,'Exactly one selected portal');
 assert(tiles[3].querySelector('a').getAttribute('href')==='/clients/honor','HONOR route preserved');
 assert(document.documentElement.scrollWidth<=innerWidth,'Tiles fit the viewport');
 for(const tile of tiles){for(const action of tile.querySelectorAll('.btn'))assert(action.scrollWidth<=action.clientWidth+1,'Action labels fit without clipping');}

 flushSync(()=>root.render(<ClientOrganisationTiles value="mpact" disabled={true} onChange={()=>{throw Error('Busy selection changed')}}/>));
 assert([...document.querySelectorAll('button')].every(button=>button.disabled),'Busy state prevents changing client');
 flushSync(()=>root.render(<Fixture/>)); document.documentElement.dataset.theme='light';
 for(const img of document.querySelectorAll('img')){img.src=${JSON.stringify(logos)}[img.getAttribute('src')];await img.decode();}
 document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: client branding, organisation selection, Discovery management, portal links, responsive layout and busy state.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(error)});
` }, bundle: true, jsx: 'automatic', outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' } });
writeFileSync(join(dir, 'app.css'), readFileSync('src/styles.css', 'utf8') + readFileSync('src/pages/evidence-register.css', 'utf8') + readFileSync('src/pages/client-portal.css', 'utf8') + readFileSync('src/design-system.css', 'utf8'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><html data-theme="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><main class="evidence-register-page"><div class="client-admin-panel"><div id="fixture" style="padding:24px"></div></div></main><pre id="result" style="white-space:pre-wrap"></pre><script src="test.js"></script></body></html>');
for (const width of [1400, 390]) await runBrowserTest(dir, { width, height: 1000 }, {beforeCheck: async(page,command)=>{
 await command(page,'Runtime.evaluate',{expression:`new Promise(resolve=>{const check=()=>document.body.dataset.result?resolve():setTimeout(check,30);check()})`,awaitPromise:true});
 const screenshot=await command(page,'Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
 writeFileSync(resolve('artifacts/client-selector-'+width+'.png'),Buffer.from(screenshot.data,'base64'));
}});
