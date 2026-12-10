import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'assessment-sections-'));
await build({entryPoints:[resolve('scripts/test-assessment-sections-browser.tsx')],bundle:true,outfile:join(dir,'test.js'),jsx:'automatic',define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl','.png':'dataurl','.ttf':'dataurl'},plugins:[{name:'public-assets',setup(b){b.onResolve({filter:/^\//},args=>({path:resolve('public',args.path.slice(1))}));}}]});
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1440,height:1000});
