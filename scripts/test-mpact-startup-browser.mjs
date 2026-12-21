import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(), 'mpact-startup-'));
const mocks = {
  'src/lib/tenant.ts': `export const TENANT={id:'mpact',name:'Mpact',logo:'/logos/mpact.svg'};export const TENANT_ID='mpact';`,
  'src/lib/supabase.ts': `window.startupTest={};export const cloudEnabled=true;export const SUPABASE_URL='';export const SUPABASE_ANON_KEY='';
    export const supabase={auth:{
      getUser:async()=>({data:{user:{id:'client',email:'client@example.test'}}}),
      getSession:()=>new Promise(resolve=>window.startupTest.auth=session=>resolve({data:{session}})),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})
    },rpc:async()=>({data:null}),from(table){const chain={select(){return chain},eq(){return chain},order(){return chain},
      maybeSingle:()=>new Promise(resolve=>window.startupTest.account=()=>resolve({data:{user_id:'client',display_name:'Provider administrator',tenant_id:'mpact',enabled:true}})),
      then(resolve){resolve({data:[]})}};return chain}};`,
  'src/components/ClientDashboard.tsx': `export function ClientDashboard(){return <div>Dashboard ready</div>}`,
};
await build({ stdin: { resolveDir: resolve('.'), loader: 'tsx', contents: `
  import {createRoot} from 'react-dom/client';import {ClientPortal} from './src/pages/ClientPortal';
  const errors=[];window.addEventListener('error',event=>errors.push(event.message));
  const tick=()=>new Promise(done=>setTimeout(done,70));
  const assert=(value,message)=>{if(!value)throw Error(message)};
  const root=createRoot(document.getElementById('fixture'));
  async function test(){
    let partial=false;const observer=new MutationObserver(()=>{if(document.querySelector('.client-header')&&!document.querySelector('.client-side-tabs'))partial=true});
    observer.observe(document.getElementById('fixture'),{childList:true,subtree:true});
    root.render(<ClientPortal/>);await tick();
    assert(document.querySelector('.client-portal-startup'),'Session restoration shows startup indicator');
    assert(!document.querySelector('.client-header')&&!document.querySelector('input[type=email]'),'No partial banner or login flash');
    window.startupTest.auth({user:{id:'client',email:'client@example.test'}});await tick();
    assert(document.querySelector('.client-portal-startup')&&!document.querySelector('.client-header'),'Account loading keeps shell hidden');
    window.startupTest.account();await tick();await tick();
    assert(document.querySelector('.client-header')&&document.querySelector('.client-side-tabs'),'Header and sidebar appear together: '+document.body.textContent+' Errors: '+errors.join('; '));
    assert(document.body.textContent.includes('Dashboard ready'),'Dashboard appears with complete shell');
    assert(!partial,'No intermediate render contains a header without the sidebar');observer.disconnect();
    root.render(null);await tick();root.render(<ClientPortal/>);await tick();window.startupTest.auth(null);await tick();
    assert(document.querySelector('input[type=email]'),'Signed-out users reach the login after auth resolves');
    document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: delayed session and account loading, no partial banner, complete shell reveal and signed-out login';
  }
  test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result').textContent=error.stack||String(error)});
  ` }, bundle: true, jsx: 'automatic', loader: { '.png': 'dataurl' }, outfile: join(dir, 'test.js'), define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'startup-mocks', setup(b) {
    b.onResolve({ filter: /^\// }, args => args.kind === 'url-token' ? { path: args.path, external: true } : undefined);
    b.onResolve({ filter: /\?url$/ }, args => ({ path: args.path, namespace: 'url' }));
    b.onLoad({ filter: /.*/, namespace: 'url' }, () => ({ contents: 'export default "unused-worker";', loader: 'js' }));
    b.onLoad({ filter: /\.[tj]sx?$/ }, args => { const key = args.path.replaceAll('\\', '/').slice(resolve('.').replaceAll('\\', '/').length + 1); return mocks[key] ? { contents: mocks[key], loader: 'tsx' } : undefined; });
  } }],
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir, { width: 1400, height: 900 });
await runBrowserTest(dir, { width: 390, height: 844 });
