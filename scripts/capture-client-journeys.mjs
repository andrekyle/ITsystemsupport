import {spawn} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
let id=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function connect(url){return new Promise((resolve,reject)=>{const s=new WebSocket(url);s.addEventListener('open',()=>resolve(s),{once:true});s.addEventListener('error',reject,{once:true});});}
function call(s,method,params={}){return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>reject(Error(method+' timed out')),60000);const listener=e=>{const r=JSON.parse(e.data);if(r.id!==n)return;s.removeEventListener('message',listener);clearTimeout(timer);r.error?reject(Error(r.error.message)):resolve(r.result);};s.addEventListener('message',listener);s.send(JSON.stringify({id:n,method,params}));});}
const profile=mkdtempSync(join(tmpdir(),'itss-journey-capture-'));
const child=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-gpu','--no-first-run',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{windowsHide:true});
let browser,page;
try{
 const address=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Browser startup timeout')),20000);child.on('error',reject);child.stderr.on('data',b=>{output+=b;const m=output.match(/DevTools listening on (ws:\/\/\S+)/);if(m){clearTimeout(timer);resolve(m[1]);}});});
 browser=await connect(address);const pages=await(await fetch(`http://${new URL(address).host}/json/list`)).json();page=await connect(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
 await call(page,'Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:2,mobile:false});
 await call(page,'Runtime.enable');page.addEventListener('message',e=>{const event=JSON.parse(e.data);if(event.method==='Runtime.exceptionThrown')console.log(JSON.stringify(event.params.exceptionDetails));});
 await call(page,'Network.enable');await call(page,'Network.setBlockedURLs',{urls:['*supabase.co*','*supabase.com*']});
 const out=resolve('sites/four-journeys/dist/assets');mkdirSync(out,{recursive:true});
 for(const screen of (process.env.JOURNEY_SCREENS?.split(',') || ['facilitator','facilitator-tracker','learner','learner-unit','client','client-ai','assessor','moderator'])){
  await call(page,'Page.navigate',{url:`http://127.0.0.1:5186/tmp-media/journey-capture.html?screen=${screen}`});
  for(let i=0;i<90;i++){await sleep(500);const r=await call(page,'Runtime.evaluate',{expression:'document.documentElement.dataset.captureReady',returnByValue:true});if(r.result?.value==='true')break;if(i===89)throw Error('Capture did not load: '+screen);}
  if(screen==='client')await call(page,'Runtime.evaluate',{expression:"document.querySelector('.client-team-qualifications details')?.setAttribute('open','')"});
  await sleep(700);
  const r=await call(page,'Runtime.evaluate',{expression:'document.body.innerText',returnByValue:true});
  if(/Sign in to your account|No qualifications have been assigned|Something went wrong/.test(r.result.value))throw Error('Invalid screenshot: '+screen);
  console.log(screen+': '+r.result.value.slice(0,650).replace(/\n/g,' | '));
  const shot=await call(page,'Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(join(out,screen+'.png'),Buffer.from(shot.data,'base64'));
 }
}finally{if(page)page.close();if(browser){await call(browser,'Browser.close');browser.close();}else child.kill();}
