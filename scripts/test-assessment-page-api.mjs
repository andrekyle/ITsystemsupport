import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=mkdtempSync(join(tmpdir(),'assessment-page-api-'));
await build({entryPoints:[resolve('api/read-assessment-page.ts')],bundle:true,platform:'node',format:'esm',outfile:join(dir,'api.mjs')});
const {default:handler}=await import(pathToFileURL(join(dir,'api.mjs')).href);
const previousFetch=globalThis.fetch;
const names=['OPENAI_API_KEY','SUPABASE_URL','SUPABASE_ANON_KEY'];
const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));
process.env.OPENAI_API_KEY='test-only';process.env.SUPABASE_URL='https://assessment-test.invalid';process.env.SUPABASE_ANON_KEY='test-only';
let administrator=true, aiCalls=0, mode='text', authStatus=200;
const image='data:image/jpeg;base64,aA==';
const transcript='SUMMATIVE ASSESSMENT\nQuestion 2: Explain network standards. (5 marks)';
globalThis.fetch=async (url,init)=>{
  if(String(url).endsWith('/rpc/can_manage_qualifications'))return Response.json(administrator,{status:authStatus});
  assert.equal(String(url),'https://api.openai.com/v1/responses');aiCalls++;
  const request=JSON.parse(init.body);
  assert.equal(request.input[1].content[1].image_url,image);
  if(mode==='error')return new Response('Unavailable',{status:503});
  return Response.json({output_text:JSON.stringify({text:mode==='text'?transcript:'',blank:mode==='blank',unreadable:mode==='unreadable'}),usage:{input_tokens:20,output_tokens:10,total_tokens:30}});
};
const request=(body={image,pageNumber:8},authenticated=true)=>new Request('https://assessment-test.invalid/api/read-assessment-page',{
  method:'POST',headers:{'Content-Type':'application/json',...(authenticated?{Authorization:'Bearer test-only'}:{})},body:JSON.stringify(body),
});
try{
  assert.equal((await handler(request(undefined,false))).status,401);
  assert.equal(aiCalls,0,'Anonymous callers cannot request transcription');
  administrator=false;assert.equal((await handler(request())).status,403);administrator=true;
  authStatus=401;assert.equal((await handler(request())).status,401,'Expired tokens request renewal instead of reporting a role failure');authStatus=200;
  assert.equal(aiCalls,0,'Non-admin callers cannot request transcription');
  assert.equal((await handler(request({image:'https://example.invalid/image.jpg',pageNumber:8}))).status,400);
  assert.equal((await handler(request({image,pageNumber:251}))).status,400);
  assert.equal((await handler(request({image:'x'.repeat(4_000_001),pageNumber:8}))).status,413);
  assert.equal(aiCalls,0,'Invalid and oversized inputs never reach AI');
  let result=await handler(request());assert.equal(result.status,200);
  let body=await result.json();assert.equal(body.text,transcript);assert.equal(body.usage.total_tokens,30);
  mode='blank';result=await handler(request());assert.equal(result.status,200);assert.equal((await result.json()).blank,true);
  mode='unreadable';result=await handler(request());assert.equal(result.status,422);assert.match((await result.json()).error,/Page 8.*nothing was published/);
  mode='error';assert.equal((await handler(request())).status,502);
  console.log('PASS: scanned assessment transcription; admin authorization; input bounds; preserved text and marks; blank pages; unreadable content and service errors.');
}finally{
  globalThis.fetch=previousFetch;
  for(const name of names){if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}
}
