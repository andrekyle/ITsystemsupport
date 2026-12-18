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
try{await runBrowserTest(dir,{width:1280,height:1000},{url:`http://127.0.0.1:${server.address().port}/`,timeoutMs:120000,beforeCheck:async(page,command)=>{
  async function evaluate(expression) {
    const result=await command(page,'Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  const status=await evaluate(`new Promise(resolve=>{const check=()=>document.body.dataset.result?resolve(document.body.dataset.result):setTimeout(check,30);check()})`);
  if(status!=='passed')throw new Error(await evaluate('document.getElementById("result").textContent'));
  for(const y of [0.174,0.23,0.30,0.367,0.62,0.66,0.691,0.714,0.737]) {
    for(const x of [0.44,0.8]) {
      const point=await evaluate(`(()=>{
        const paper=document.querySelectorAll('.replica-page')[2];
        const initial=paper.getBoundingClientRect();
        const field=[...paper.querySelectorAll('.replica-field')].find(el=>{const r=el.getBoundingClientRect();const px=initial.left+initial.width*${x};const py=initial.top+initial.height*${y};return px>r.left&&px<r.right&&py>r.top&&py<r.bottom});
        if(!field)throw new Error('No checklist field at ${x},${y}');
        field.scrollIntoView({block:'center'});
        const r=paper.getBoundingClientRect();return{x:r.left+r.width*${x},y:r.top+r.height*${y}};
      })()`);
      await command(page,'Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
      await command(page,'Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
      await command(page,'Input.insertText',{text:`cell-${x}-${y}`});
      const result=await evaluate(`(()=>{const el=document.activeElement;const css=getComputedStyle(el);return{native:el.matches('.replica-input'),value:el.value,background:css.backgroundColor,outline:css.outlineStyle}})()`);
      if(!result.native||!result.value.includes(`cell-${x}-${y}`)||result.background!=='rgba(0, 0, 0, 0)'||result.outline!=='dashed')throw new Error(`Checklist pointer editing failed at ${x},${y}: ${JSON.stringify(result)}`);
    }
  }
  await evaluate(`document.getElementById('result').textContent+=' All 63 checklist cells covered; real pointer typing passed across all nine rows.'`);
}});}
finally{server.close();}
