const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const compiled = ts.transpile(fs.readFileSync('api/regional-location-search.ts', 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
const api = {};
new Function('exports', compiled)(api);
const originalFetch = global.fetch;
const savedEnv = Object.fromEntries(['SUPABASE_URL','SUPABASE_ANON_KEY','PHOTON_GEOCODING_URL'].map(key => [key,process.env[key]]));
process.env.SUPABASE_URL = 'https://cloud.example.invalid'; process.env.SUPABASE_ANON_KEY = 'test';
process.env.PHOTON_GEOCODING_URL = 'https://maps.example.invalid/api/';
let permitted = true, calls = [];
global.fetch = async (url, init) => {
  calls.push(String(url));
  if (String(url).includes('/rpc/')) return Response.json(permitted);
  assert.equal(new URL(url).searchParams.get('q'), 'New Town');
  assert.equal(new URL(url).searchParams.get('countrycode'), 'ZA', 'South Africa is searched before global namesakes');
  return Response.json({ features: [
    { geometry: { type:'Point',coordinates:[28.2,-26.1] }, properties:{ name:'New Town',state:'Gauteng',country:'South Africa' } },
    { geometry: { type:'Point',coordinates:[999,999] }, properties:{ name:'Invalid' } },
  ] });
};
const request = (query, auth = true) => new Request('https://app.example.invalid/api/regional-location-search', {
  method:'POST',headers: auth ? { Authorization:'Bearer test','Content-Type':'application/json' } : {}, body:JSON.stringify({query}),
});
(async()=>{
  assert.equal((await api.default(new Request('https://app.example.invalid'))).status,405);
  assert.equal((await api.default(request('New Town',false))).status,401); assert.equal(calls.length,0);
  permitted=false; assert.equal((await api.default(request('New Town'))).status,403);
  permitted=true; assert.equal((await api.default(request('x'))).status,400);
  const response=await api.default(request('  New   Town  ')); assert.equal(response.status,200);
  const data=await response.json(); assert.deepEqual(data.locations,[{name:'New Town',label:'New Town, Gauteng, South Africa',province:'Gauteng',lat:-26.1,lng:28.2}]);
  const count=calls.filter(url=>url.includes('maps.example')).length;
  assert.equal((await api.default(request('new town'))).status,200);
  assert.equal(calls.filter(url=>url.includes('maps.example')).length,count,'Repeated searches use the cache');
  assert.equal((await api.default(request('Another Town'))).status,429,'Rapid different queries are throttled');
  console.log('PASS: authenticated place lookup, management permission, query validation, provider mapping, invalid coordinates, caching and throttling.');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{
  global.fetch=originalFetch;for(const [key,value] of Object.entries(savedEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
