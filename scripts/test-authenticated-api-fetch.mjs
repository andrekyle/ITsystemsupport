import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=mkdtempSync(join(tmpdir(),'authenticated-api-'));
await build({entryPoints:[resolve('src/lib/authenticatedApiFetch.ts')],bundle:true,platform:'node',format:'esm',outfile:join(dir,'auth.mjs'),define:{'import.meta.env':'{}'}});
await build({entryPoints:[resolve('src/lib/authSessionStorage.ts')],bundle:true,platform:'node',format:'esm',outfile:join(dir,'storage.mjs')});
const {createAuthenticatedApiFetch}=await import(pathToFileURL(join(dir,'auth.mjs')).href);
const session=(token,expires_at)=>({data:{session:token?{access_token:token,expires_at}:null},error:null});
for(const endpoint of ['/api/read-assessment-page','/api/build-learner-workbook']){
  let refreshes=0,requests=0;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session('verified-super-user'),refreshSession:async()=>{refreshes++;return session('renewed');}}},async(url,init)=>{
    requests++;assert.equal(url,endpoint);assert.equal(new Headers(init.headers).get('Authorization'),'Bearer verified-super-user');return Response.json({ok:true});
  });
  assert.equal((await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,200);
  assert.equal(refreshes,0,'An authenticated Super User is not asked to sign in again');assert.equal(requests,1);
}
for(const original of [null,'expired']){
  let refreshes=0;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session(original,1),refreshSession:async()=>{refreshes++;return session('restored');}}},async(url,init)=>{
    assert.equal(new Headers(init.headers).get('Authorization'),'Bearer restored');return Response.json({ok:true});
  });
  assert.equal((await request('/api/read-assessment-page')).status,200);assert.equal(refreshes,1,'Missing or expired tokens are renewed before sending an image');
}
{
  let requests=0,refreshes=0;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session('old'),refreshSession:async()=>{refreshes++;return session('new');}}},async(url,init)=>{
    requests++;assert.equal(init.body,'{"image":"preserved"}');
    assert.equal(new Headers(init.headers).get('Authorization'),requests===1?'Bearer old':'Bearer new');
    return Response.json({}, {status:requests===1?401:200});
  });
  assert.equal((await request('/api/read-assessment-page',{method:'POST',body:'{"image":"preserved"}'})).status,200);
  assert.equal(requests,2);assert.equal(refreshes,1,'A server-expired token is renewed and retried once');
}
{
  let requests=0;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session('old'),refreshSession:async()=>session('new')}},async()=>{requests++;return Response.json({},{status:401});});
  await assert.rejects(request('/api/read-assessment-page'),/session could not be verified/);assert.equal(requests,2,'Retries are bounded');
}
{
  let requests=0;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session(null),refreshSession:async()=>session(null)}},async()=>{requests++;return Response.json({});});
  await assert.rejects(request('/api/read-assessment-page'),/session could not be restored/);assert.equal(requests,0,'A missing cloud session never sends an unauthenticated image');
}
{
  let refreshes=0;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session('verified'),refreshSession:async()=>{refreshes++;return session('new');}}},async()=>Response.json({error:'Not authorized'},{status:403}));
  assert.equal((await request('/api/read-assessment-page')).status,403);assert.equal(refreshes,0,'Permission denials are not bypassed');
}
{
  let refreshes=0,release;
  const request=createAuthenticatedApiFetch({auth:{getSession:async()=>session(null),refreshSession:async()=>{refreshes++;await new Promise(resolve=>{release=resolve;});return session('shared');}}},async()=>Response.json({}));
  const requests=[request('/api/read-assessment-page'),request('/api/build-learner-workbook')];
  await new Promise(resolve=>setTimeout(resolve,0));release();await Promise.all(requests);assert.equal(refreshes,1,'Concurrent requests share a single session renewal');
}
console.log('PASS: verified Super User token forwarding, automatic session renewal, one retry on expiration, retained request body, bounded failures, permission checks and concurrent refresh.');
{
  const {authSessionStorage}=await import(pathToFileURL(join(dir,'storage.mjs')).href);
  const local=new Map(),tab=new Map();let full=false,tabFull=false;
  globalThis.localStorage={getItem:key=>local.get(key)??null,setItem:(key,value)=>{if(full)throw Error('Quota exceeded');local.set(key,value);},removeItem:key=>local.delete(key)};
  globalThis.sessionStorage={getItem:key=>tab.get(key)??null,setItem:(key,value)=>{if(tabFull)throw Error('Quota exceeded');tab.set(key,value);},removeItem:key=>tab.delete(key)};
  const key='sb-test-auth-token';
  authSessionStorage.setItem(key,'verified-session');assert.equal(authSessionStorage.getItem(key),'verified-session');
  full=true;authSessionStorage.setItem(key,'renewed-session');assert.equal(authSessionStorage.getItem(key),'renewed-session');
  assert([...tab.values()].some(value=>value.includes('renewed-session')),'A full local cache retains refreshed credentials in sessionStorage');
  tabFull=true;authSessionStorage.setItem(key,'memory-session');assert.equal(authSessionStorage.getItem(key),'memory-session','A full tab cache preserves the current session in memory');
  authSessionStorage.removeItem(key);assert.equal(authSessionStorage.getItem(key),null,'Sign-out clears fallback credentials');
  console.log('PASS: verified cloud session survives full localStorage and sessionStorage; sign-out clears credentials.');
}
