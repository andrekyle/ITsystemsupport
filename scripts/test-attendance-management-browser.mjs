import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';

const dir = mkdtempSync(join(tmpdir(), 'attendance-management-'));
await build({entryPoints:[resolve('scripts/test-attendance-management-browser.tsx')], bundle:true,
  outfile:join(dir,'test.js'), jsx:'automatic', define:{'import.meta.env':'{}'},
  loader:{'.svg':'dataurl','.png':'dataurl','.ttf':'dataurl'},
  plugins:[{name:'attendance-fixture',setup(builder){
    builder.onResolve({filter:/^\.\.\/lib\/sync$/},args => args.importer.endsWith('Attendance.tsx') ? {path:'attendance-sync',namespace:'fixture'} : undefined);
    builder.onResolve({filter:/^attendance-real-sync$/},()=>({path:resolve('src/lib/sync.ts'),namespace:'file'}));
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:`
      export * from 'attendance-real-sync';
      import {flushKey as realFlush} from 'attendance-real-sync';
      export async function flushKey(key, cloud) {
        if (globalThis.pauseAttendanceFlush) {
          globalThis.pauseAttendanceFlush = false;
          await new Promise(resolve => { globalThis.releaseAttendanceRefresh = resolve; });
        }
        return realFlush(key, cloud);
      }
    `}));
    builder.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:'test-url'}));
    builder.onLoad({filter:/.*/,namespace:'test-url'},()=>({contents:'export default "unused-test-worker";',loader:'js'}));
    builder.onResolve({filter:/^\//},args=>({path:resolve('public',args.path.slice(1))}));
  }}]});
writeFileSync(join(dir,'index.html'),'<!doctype html><html><head><meta charset="UTF-8"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1440,height:1000});
