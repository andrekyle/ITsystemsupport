import { build } from "esbuild";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { runBrowserTest } from "./browser-test-runner.mjs";

const dir=resolve("node_modules/.cache/practical-task-pdf-test");
mkdirSync(dir,{recursive:true});
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs",join(dir,"pdf.worker.mjs"));
// Run with the supplied original: node scripts/test-practical-task-pdf.mjs [PDF path]
copyFileSync(process.argv[2] ?? "SAQA-114074  - Practical task.pdf",join(dir,"practical.pdf"));
await build({entryPoints:[resolve("scripts/test-practical-task-pdf-browser.tsx")],bundle:true,format:"esm",jsx:"automatic",outfile:join(dir,"test.js"),
  define:{"import.meta.env":'{"BASE_URL":"./"}'},loader:{".svg":"dataurl",".png":"dataurl",".ttf":"dataurl"},
  plugins:[{name:"worker",setup(b){
    b.onResolve({filter:/^\//},args=>({path:resolve("public",args.path.slice(1))}));
    b.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:"worker"}));
    b.onLoad({filter:/.*/,namespace:"worker"},()=>({contents:'export default "./pdf.worker.mjs";'}));
  }}]});
writeFileSync(join(dir,"index.html"),'<!doctype html><html><head><link rel="stylesheet" href="test.css"></head><body><main id="fixture" class="content"></main><pre id="result">Running</pre><script type="module" src="test.js"></script></body></html>');
const server=createServer((request,response)=>{
  const path=decodeURIComponent(new URL(request.url,"http://localhost").pathname).replace(/^\//,"")||"index.html";
  if(path.includes("..")){response.writeHead(400).end();return;}
  try {
    let data;try{data=readFileSync(join(dir,path));}catch{data=readFileSync(resolve("public",path));}
    response.setHeader("Content-Type",({html:"text/html",js:"text/javascript",mjs:"text/javascript",css:"text/css",svg:"image/svg+xml",wasm:"application/wasm"})[path.split('.').at(-1)]||"application/octet-stream");
    response.end(data);
  }catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
try{await runBrowserTest(dir,{width:1280,height:1000},{url:`http://127.0.0.1:${server.address().port}/`,timeoutMs:120000});}
finally{server.close();}
