import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runBrowserTest } from "./browser-test-runner.mjs";
const dir=mkdtempSync(join(tmpdir(),"cohort-table-"));
await build({entryPoints:[resolve("scripts/test-cohort-table-browser.tsx")],bundle:true,outfile:join(dir,"test.js"),jsx:"automatic",define:{"import.meta.env":"{}"},loader:{".svg":"dataurl",".png":"dataurl",".ttf":"dataurl"},plugins:[{name:"local-cohort-fixture",setup(b){
  b.onLoad({filter:/[\\/]supabase\.ts$/},()=>({loader:"js",contents:'export const supabase=null,cloudEnabled=false,SUPABASE_URL="",SUPABASE_ANON_KEY="";export const makeHeadlessClient=()=>null;'}));
  b.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:"test-url"}));
  b.onLoad({filter:/.*/,namespace:"test-url"},()=>({contents:'export default "unused-test-worker";',loader:"js"}));
  b.onResolve({filter:/^\//},args=>({path:resolve("public",args.path.slice(1))}));
}}]});
writeFileSync(join(dir,"index.html"),'<!doctype html><html data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"><style>body{display:block;padding:16px;height:auto;overflow:auto}#result{white-space:pre-wrap}</style></head><body><div id="fixture"></div><pre id="result">Running</pre><script src="test.js"></script></body></html>');
for(const width of [1440,390]) {
  console.log(`${width}px`);
  await runBrowserTest(dir,{width,height:1000},{beforeCheck:async(page,command)=>{
    await command(page,"Runtime.evaluate",{expression:'new Promise(resolve=>{const check=()=>document.body.dataset.result?resolve():setTimeout(check,30);check();})',awaitPromise:true});
    const shot=await command(page,"Page.captureScreenshot",{format:"png"});
    writeFileSync(resolve(`tmp-media/cohort-table-${width}.png`),Buffer.from(shot.data,"base64"));
  }});
  if(process.exitCode)break;
}
