import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Reproduce an installed app retaining the original full-page image in its cache.
const origin='https://assessment.test';
const manifest=JSON.parse(readFileSync('src/data/assessment8968.json','utf8'));
const cached=new Map([[`${origin}/assessments/67465/8968/page-5.svg`,new Response('OLD FULL PAGE WITH TEXT')]]);
const handlers={};
runInNewContext(readFileSync('public/sw.js','utf8'),{
  self:{location:{origin},addEventListener:(name,handler)=>{handlers[name]=handler;}},
  URL,
  caches:{match:async request=>cached.get(request.url)?.clone(),open:async()=>({put:async(request,response)=>{cached.set(request.url,response);}})},
  fetch:async request=>new Response(readFileSync('public'+new URL(request.url).pathname,'utf8')),
});
for(const page of manifest.pages){
  let response;
  handlers.fetch({request:new Request(origin+page.src),respondWith:promise=>{response=promise;}});
  assert(response,'Assessment artwork handled by existing installed service worker');
  assert.equal(await (await response).text(),readFileSync('public'+page.src,'utf8'),'Loads current text-free artwork even when the old full-page image is cached');
}
assert(cached.has(`${origin}/assessments/67465/8968/page-5.svg`),'Test retains the stale asset instead of relying on clearing user caches');
console.log('Passed: all 20 HTML pages load current artwork with the existing service worker and stale full-page images cached.');
