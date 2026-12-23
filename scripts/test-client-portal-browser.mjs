import {build} from 'esbuild';
import {mkdtempSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {runBrowserTest} from './browser-test-runner.mjs';
const preview=process.argv.includes('--provider-preview');
const honor=process.argv.includes('--honor');
const discovery=process.argv.includes('--discovery');
const mpact=process.argv.includes('--mpact');
const foreignAccount=process.argv.includes('--foreign-account');
const emptyCohort=process.argv.includes('--empty-cohort');
const snapshots=process.argv.includes('--screenshots');
const screenshotDir=resolve('tmp-media/mpact-tabs');
if(snapshots)mkdirSync(screenshotDir,{recursive:true});
const dir=mkdtempSync(join(tmpdir(),'client-portal-'));
const entry=`
import {clientActivityRows} from './src/components/ClientReportView';
import React from 'react';import{createRoot}from'react-dom/client';import{ClientPortal}from'./src/pages/ClientPortal';
import './src/styles.css';
import './src/design-system.css';
const browserErrors=[];window.addEventListener('error',event=>browserErrors.push(event.message));
const tick=()=>new Promise(r=>setTimeout(r,50));
const until=async f=>{for(let i=0;i<100;i++){if(f())return;await tick()}throw Error('Timed out: '+document.body.textContent+' Errors: '+browserErrors.join('; '))};
function input(id,value){const el=document.querySelector(id);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));}
function assert(v,m){if(!v)throw Error(m)}
let aiRequest;
const nativeFetch=window.fetch;
window.fetch=(url,options)=>{
 if(url==='/api/generate-report'){aiRequest=JSON.parse(options.body);return new Promise(resolve=>setTimeout(()=>resolve(Response.json({intro:'Published client cohort only.',sections:[{heading:'Recorded findings',paragraphs:['Review the available programme records.'],bullets:['Confirm missing programme dates.']}],recommendations:['Follow up on unavailable records.']})),750));}
 return nativeFetch(url,options);
};
(async()=>{try{
const activity=clientActivityRows({learners:[{unitProgress:[{activities:{Formative:true,Summative:false}},{activities:{Formative:false}}]},{unitProgress:null}]});
assert(activity.find(r=>r.label==='Summative').incomplete===1,'False activity is incomplete');
assert(activity.find(r=>r.label==='Summative').missing===1,'Missing activity is not recorded');
assert(activity.find(r=>r.label==='Formative').complete===1,'True activity is complete');
localStorage.setItem('itss.profiles',JSON.stringify([{id:'foreign',name:'Foreign cached learner',role:'Learner'}]));
sessionStorage.setItem('itss.aiAssistant.v1',JSON.stringify({msgs:[{role:'assistant',text:'Foreign cached learner report'}],promptHist:['Foreign cached learner'],question:'Foreign cached learner'}));
localStorage.setItem('itss.reportBriefHistory.v1',JSON.stringify(['Foreign cached learner brief']));
createRoot(document.getElementById('root')).render(<ClientPortal/>);
${discovery ? `await until(()=>document.querySelector('.client-discovery-signin'));assert(document.querySelector('.client-login-discovery-demo'),'Discovery branded landing');document.querySelector('.client-discovery-signin').click();` : ''}
await until(()=>document.querySelector('input[type=email]'));
assert(document.body.textContent.includes('Sign in to ${honor ? 'HONOR' : mpact ? 'Mpact' : discovery ? 'Discovery' : 'Investec'}'),'Client branded login');
${honor ? "assert(document.querySelector('.client-honor'),'HONOR theme'); assert(document.querySelector('.client-brand img').getAttribute('src')==='/logos/honor.svg','HONOR logo'); assert(document.body.textContent.includes('A smarter future.'),'HONOR heading');" : mpact ? "assert(document.querySelector('.client-mpact'),'Mpact portal theme'); assert(document.querySelector('.client-brand img').getAttribute('src')==='/logos/mpact.svg','Official Mpact logo'); assert(document.body.textContent.includes('Make an impact.'),'Mpact login heading'); assert(!document.body.textContent.includes('Investec'),'No other organisation branding');" : ''}
assert(document.documentElement.scrollWidth<=window.innerWidth,'Login fits the viewport');
assert(!document.body.textContent.includes('Create account'),'No public signup');
input('input[type=email]','client@example.test');input('#client-password','client-password');await tick();document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
${honor ? `
${foreignAccount ? `await until(()=>document.body.textContent.includes('no active HONOR client invitation'));
assert(!document.body.textContent.includes('Alice Example'),'MPACT membership cannot load HONOR data');
document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: HONOR rejects MPACT membership before loading records.';return;` : ''}
` : ''}
await until(()=>document.body.textContent.includes('${emptyCohort ? 'Published report' : 'Alice Example'}'));
${honor ? "assert(!document.querySelector('.mpact-regional-panel'),'HONOR never mounts MPACT regional data');assert(!document.body.textContent.includes('Regional learner documents'),'HONOR has no MPACT regional navigation');" : ''}
assert(!document.body.textContent.includes('Bob Other Tenant'),'No other client cohort');
assert(document.body.textContent.includes('Published report'),'Published document');
${mpact ? `
for(const label of ['Dashboard','My account','Your cohort','B-BBEE compliance','Evidence and reports','Regional learner documents'${preview ? ",'AI Assistant'" : ''}]) {
 const tab=[...document.querySelectorAll('.client-side-tabs button')].find(button=>button.textContent.trim()===label);
 assert(tab,'Missing tab '+label);tab.click();await tick();await tick();
 const portal=document.querySelector('.client-portal');
 assert(getComputedStyle(portal).getPropertyValue('--bg-sidebar').trim()==='#f5f0ed','Shared shell tokens on '+label);
 assert(getComputedStyle(document.querySelector('.client-header')).minHeight==='52px','Consistent header on '+label);
 assert(getComputedStyle(document.querySelector('.client-side-tabs')).backgroundColor==='rgb(245, 240, 237)','Consistent sidebar on '+label);
 assert(document.documentElement.scrollWidth<=innerWidth,'No page overflow on '+label);
 if(label==='Your cohort')assert(getComputedStyle(document.querySelector('.client-collapsible')).position==='static','Cohort is a normal page');
 ${snapshots ? 'window.snapshotRequested=label;await until(()=>window.snapshotRequested===null);' : ''}
}
[...document.querySelectorAll('.client-side-tabs button')].find(button=>button.textContent.trim()==='Dashboard').click();await tick();
` : ''}
${preview ? "assert(document.body.textContent.includes('Provider preview'),'Provider preview label'); assert(document.body.textContent.includes('Manage client access'),'Provider management link');" : ''}
${preview ? `document.querySelector('.client-ai-tab').click();await until(()=>document.querySelector('.client-report-assistant'));
assert(!document.body.textContent.includes('Foreign cached learner'),'Client AI never displays staff browser profiles or chat history');
${emptyCohort ? `assert(document.querySelector('.client-report-assistant').textContent.includes('No learners have been published'),'Empty client cohort is explicit');assert(!document.querySelector('.client-report-assistant textarea'),'Empty cohort cannot request a report');assert(!aiRequest,'Empty cohort never sends AI requests');` : `const prompt=document.querySelector('.client-report-assistant textarea');assert(document.querySelectorAll('.client-chat-suggestions button').length===6,'Six client-specific report suggestions');document.querySelector('.client-chat-suggestions button').click();await tick();assert(prompt.value.includes('published learner cohort'),'Suggestion fills composer');assert(document.querySelector('.client-report-assistant').scrollWidth<=document.querySelector('.client-report-assistant').clientWidth,'Chat fits viewport');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(prompt,'Summarise this cohort');prompt.dispatchEvent(new Event('input',{bubbles:true}));await tick();prompt.closest('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await until(()=>aiRequest);await tick();assert(document.querySelector('.client-chat-thinking.is-busy img'),'Busy mascot visible');assert(Number(document.querySelector('[role=progressbar]').getAttribute('aria-valuenow'))<100,'Pending progress stays below completion');assert(aiRequest.data.totalLearners===1,'Published cohort count sent to AI');assert(aiRequest.data.learners[0].name==='Alice Example','Only published learners sent to AI');assert(!JSON.stringify(aiRequest).includes('Foreign cached learner'),'Cached staff records absent from AI payload and history');await until(()=>document.querySelector('.client-report-message.assistant'));assert(document.querySelector('[role=progressbar]').getAttribute('aria-valuenow')==='100','Successful answer completes progress');assert(aiRequest.mode==='report' && aiRequest.kind==='client-portal','Client requests structured report');assert(document.querySelector('.client-formatted-report table'),'Report includes data table');assert(document.querySelector('.client-report-bar svg'),'Report includes chart');assert(document.querySelector('.client-formatted-report').textContent.includes('Recorded findings'),'Section headings rendered');assert(document.querySelector('.client-formatted-report').textContent.includes('Recommended actions'),'Actions rendered');const originalOpen=window.open;const printed=document.implementation.createHTMLDocument('Report');let printCalled=false;window.open=()=>({document:printed,focus(){},print(){printCalled=true}});document.querySelector('.client-chat-print').click();assert(printCalled && printed.querySelector('table') && printed.querySelector('svg') && printed.querySelector('style'),'Print preserves table, chart and report styles');window.open=originalOpen;document.querySelector('[aria-label="Start a new chat"]').click();await tick();assert(!document.querySelector('.client-report-message'),'New chat clears conversation');assert(!document.querySelector('[role=progressbar]'),'New chat clears progress');assert(document.querySelector('.client-chat-welcome'),'New chat restores welcome');`}
` : ''}
assert([...document.querySelectorAll('.client-brand img')].filter(image=>image.getClientRects().length).length===1,'Exactly one visible client logo');
assert(document.querySelector('.client-compliance'),'B-BBEE compliance section');
assert(!document.querySelector('.client-evidence-panel input[type=file]'),'Client cannot upload evidence');
assert(!document.body.textContent.includes('Edit learner'),'No edit controls');
const category=[...document.querySelectorAll('.client-filters button')].find(b=>b.textContent==='Registers');category.click();await tick();assert(document.body.textContent.includes('No registers published yet'),'Category filter');
[...document.querySelectorAll('.client-header button')].find(button=>button.textContent==='Sign out').click();await until(()=>document.querySelector('input[type=email]'));
assert(!document.body.textContent.includes('Alice Example'),'Sign out clears client data');
document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: branded client login, published-only AI reports, staff-cache isolation, filtering and sign-out data clearing.';
}catch(e){document.body.dataset.result='failed';document.getElementById('result').textContent=e.stack}})();`;
const mocks={
 'src/lib/supabase.ts':`let listener;let session=null;const identity={user:{id:'client-user',email:'client@example.test'}};export const supabase={async rpc(){return{data:null,error:null}},auth:{async getUser(){return{data:{user:identity.user},error:null}},onAuthStateChange(fn){listener=fn;return{data:{subscription:{unsubscribe(){}}}}},async getSession(){return{data:{session}}},async signInWithPassword(){session=identity;listener('SIGNED_IN',session);return{error:null}},async signOut(){session=null;listener('SIGNED_OUT',null);return{error:null}}},from(table){if(table==='app_state'||table==='shared_state')throw Error('Client reports must not read staff data');const chain={select(){return chain},eq(){return chain},order(){return chain},async maybeSingle(){return{data:{user_id:'client-user',display_name:'Client Viewer',tenant_id:'investec',enabled:true}}},then(resolve){resolve({data:table==='client_portal_learners'?[{learner_ref:'alice',name:'Alice Example',programme:'IT Systems Support',status:'Enrolled',start_date:'2026-07-17',end_date:'2027-07-30'}]:[{id:'doc',title:'Published report',category:'Reports',filename:'report.pdf',file_size:100,storage_path:'investec/report.pdf',published:true}]})}};return chain}};`,
 'src/lib/tenant.ts':`export const TENANT={id:'investec',name:'Investec',logo:null,superUserName:'Provider',superUserEmail:'provider@example.test'};export const TENANT_ID='investec';`,
 'src/icons.tsx':`export const Icon=()=>null;`,
};
if(preview) { mocks['src/lib/supabase.ts']=mocks['src/lib/supabase.ts'].replace("data:{user_id:'client-user',display_name:'Client Viewer',tenant_id:'investec',enabled:true}",'data:null').replace('async rpc(){return{data:null,error:null}},','').replace('from(table){',"async rpc(name){return{data:name==='can_preview_client_portal'?true:name==='current_tenant'?'investec':null,error:null}},from(table){"); }
if(mpact) {
  mocks['src/lib/supabase.ts']=mocks['src/lib/supabase.ts'].replaceAll("'investec'","'mpact'");
  mocks['src/lib/tenant.ts']="export const TENANT={id:'mpact',name:'Mpact',logo:'/logos/mpact.svg',superUserName:'Provider',superUserEmail:'provider@example.test'};export const TENANT_ID='mpact';";
}
if(honor) {
  mocks['src/lib/tenant.ts']="export const TENANT={id:'honor',name:'HONOR',logo:'/logos/honor.svg',superUserName:'Provider',superUserEmail:'provider@example.test'};export const TENANT_ID='honor';";
  mocks['src/lib/supabase.ts']=mocks['src/lib/supabase.ts'].replaceAll("'investec'", "'honor'")
    .replace('eq(){return chain}', "eq(key,value){if(key==='tenant_id'&&value!=='honor')throw Error('HONOR queried another tenant');return chain}");
  if(foreignAccount) mocks['src/lib/supabase.ts']=mocks['src/lib/supabase.ts'].replace("tenant_id:'honor',enabled:true", "tenant_id:'mpact',enabled:true");
}
if(discovery) {
  mocks['src/lib/supabase.ts']=mocks['src/lib/supabase.ts'].replaceAll("'investec'", "'discovery'");
  mocks['src/lib/tenant.ts']=mocks['src/lib/tenant.ts'].replaceAll("'investec'", "'discovery'").replace("name:'Investec'", "name:'Discovery'").replace("logo:null", "logo:'/discovery/FullLighmode.svg'");
}
if(emptyCohort) mocks['src/lib/supabase.ts']=mocks['src/lib/supabase.ts'].replace(/table==='client_portal_learners'\?\[\{.*?\}\]:/,"table==='client_portal_learners'?[]:");
mocks['src/lib/supabase.ts']+="export const cloudEnabled=true;export const SUPABASE_URL='';export const SUPABASE_ANON_KEY='';";
await build({stdin:{contents:entry,resolveDir:resolve('.'),sourcefile:'client-portal-test.tsx',loader:'tsx'},bundle:true,loader:{'.png':'dataurl'},outfile:join(dir,'test.js'),jsx:'automatic',define:{'import.meta.env':'{}'},plugins:[{name:'mocks',setup(b){b.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:'mock-url'}));b.onLoad({filter:/.*/,namespace:'mock-url'},()=>({contents:'export default \"unused-test-worker\";',loader:'js'}));b.onResolve({filter:/^\//},args=>args.kind==='url-token'?{path:args.path,external:true}:undefined);b.onLoad({filter:/\.[tj]sx?$/},args=>{const key=args.path.replaceAll('\\','/').slice(resolve('.').replaceAll('\\','/').length+1);return mocks[key]?{contents:mocks[key],loader:'tsx'}:undefined})}}]});
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="test.css"></head><body><div id="root"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
for(const width of [1400,390])await runBrowserTest(dir,{width,height:1000},snapshots?{beforeCheck:async(page,command)=>{
 for(let i=0;i<400;i++){
  const result=await command(page,'Runtime.evaluate',{expression:'({request:window.snapshotRequested,result:document.body.dataset.result})',returnByValue:true});
  const state=result.result.value;
  if(state.result)break;
  if(state.request){const shot=await command(page,'Page.captureScreenshot',{format:'png'});writeFileSync(join(screenshotDir,width+'-'+state.request.replaceAll(/[^a-z0-9]+/gi,'-')+'.png'),Buffer.from(shot.data,'base64'));await command(page,'Runtime.evaluate',{expression:'window.snapshotRequested=null'});}
  else await new Promise(r=>setTimeout(r,50));
 }
}}:{});
