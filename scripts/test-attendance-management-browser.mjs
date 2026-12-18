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
    builder.onResolve({filter:/^\.\.\/lib\/supabase$/},args => args.importer.endsWith('Attendance.tsx') ? {path:'attendance-cloud',namespace:'fixture'} : undefined);
    builder.onResolve({filter:/^attendance-real-sync$/},()=>({path:resolve('src/lib/sync.ts'),namespace:'file'}));
    builder.onLoad({filter:/^attendance-cloud$/,namespace:'fixture'},()=>({loader:'js',contents:`
      export let supabase = null;
      globalThis.setAttendanceCloud = (records, ignoreDelete = false) => {
        globalThis.attendanceCloud = records;
        globalThis.ignoreAttendanceDelete = ignoreDelete;
        supabase = records ? {from() {
          let filters = [], single = false, offset = 0, end = Infinity;
          const query = {
            select() {return query;},
            eq(key,value) {if(key === 'key') filters.push(row => row.key === value);return query;},
            in(key,values) {filters.push(row => values.includes(row[key]));return query;},
            like(key,value) {const prefix=value.replace(/%$/, '');filters.push(row => row[key].startsWith(prefix));return query;},
            order() {return query;}, range(start,last) {offset=start;end=last;return query;},
            maybeSingle() {single=true;return query;},
            then(resolve,reject) {
              const rows=[...records].map(([key,value])=>({key,value})).filter(row=>filters.every(filter=>filter(row))).sort((a,b)=>a.key.localeCompare(b.key)).slice(offset,end+1);
              return Promise.resolve({data:single?rows[0]??null:rows,error:null}).then(resolve,reject);
            }
          };return query;
        }} : null;
      };
    `}));
    builder.onLoad({filter:/^attendance-sync$/,namespace:'fixture'},()=>({loader:'js',contents:`
      export * from 'attendance-real-sync';
      import {flushKey as realFlush} from 'attendance-real-sync';
      export async function flushKey(key, cloud) {
        if (globalThis.pauseAttendanceFlush) {
          globalThis.pauseAttendanceFlush = false;
          await new Promise(resolve => { globalThis.releaseAttendanceRefresh = resolve; });
        }
        if (globalThis.attendanceCloud) {
          const value = localStorage.getItem(key);
          if (value !== null) globalThis.attendanceCloud.set(key, value);
          else if (!globalThis.ignoreAttendanceDelete) globalThis.attendanceCloud.delete(key);
          return;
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
