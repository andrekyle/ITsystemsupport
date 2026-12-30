import { build } from 'esbuild';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir=mkdtempSync(join(tmpdir(),'profile-menu-'));
await build({entryPoints:[resolve('scripts/test-profile-menu-browser.tsx')],bundle:true,outfile:join(dir,'test.js'),jsx:'automatic',define:{'import.meta.env':'{}'},plugins:[{name:'test-assets',setup(builder){
  builder.onResolve({filter:/^\//},args=>args.kind==='url-token'?{path:args.path,external:true}:undefined);
}}]});
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
for(const width of [1200,390]) await runBrowserTest(dir,{width,height:844},process.argv.includes('--screenshots')?{beforeCheck:async(page,command)=>{
  await command(page,'Runtime.evaluate',{expression:'new Promise(resolve=>{const check=()=>document.body.dataset.result?resolve():setTimeout(check,50);check();})',awaitPromise:true});
  const screenshot=await command(page,'Page.captureScreenshot',{format:'png'});
  mkdirSync('artifacts',{recursive:true});
  writeFileSync(resolve(`artifacts/profile-menu-${width}.png`),Buffer.from(screenshot.data,'base64'));
}}:{});
