import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
let id=0;
function connect(url){return new Promise((resolve,reject)=>{const s=new WebSocket(url);s.addEventListener('open',()=>resolve(s),{once:true});s.addEventListener('error',reject,{once:true});});}
function call(s,method,params={}){return new Promise((resolve,reject)=>{const n=++id;const timer=setTimeout(()=>reject(Error(method+' timed out')),60000);const listener=e=>{const r=JSON.parse(e.data);if(r.id!==n)return;s.removeEventListener('message',listener);clearTimeout(timer);r.error?reject(Error(r.error.message)):resolve(r.result);};s.addEventListener('message',listener);s.send(JSON.stringify({id:n,method,params}));});}
const profile=mkdtempSync(join(tmpdir(),'journey-site-test-'));
const child=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-gpu','--no-first-run',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{windowsHide:true});
let browser,page;
try{
 const address=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Browser startup timeout')),20000);child.on('error',reject);child.stderr.on('data',b=>{output+=b;const m=output.match(/DevTools listening on (ws:\/\/\S+)/);if(m){clearTimeout(timer);resolve(m[1]);}});});
 browser=await connect(address);const pages=await(await fetch(`http://${new URL(address).host}/json/list`)).json();page=await connect(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
 for(const width of [1440,390]){
  await call(page,'Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600});
  await call(page,'Page.navigate',{url:pathToFileURL(resolve('sites/four-journeys/dist/index.html')).href});
  await new Promise(r=>setTimeout(r,700));
  const result=await call(page,'Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
    const check=(value,message)=>{if(!value)throw Error(message);};
    const $=id=>document.getElementById(id);
    let screens=0;
    for(const tab of document.querySelectorAll('[data-journey]')){
      tab.click();check(tab.getAttribute('aria-selected')==='true','Selected tab state');
      const n=$('step-list').children.length;
      for(let i=0;i<n;i++){
        $('step-list').children[i].click();await $('screen').decode();check($('screen').naturalWidth>500,'Screenshot failed');screens++;
        $('enlarge').click();check($('lightbox').open,'Enlarge failed');$('close-lightbox').click();check(!$('lightbox').open,'Close failed');
      }
      check($('next').disabled,'Last step navigation');$('previous').click();check(!$('next').disabled,'Previous navigation');
    }
    $('tab-facilitator').click();$('tab-facilitator').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));check($('tab-learner').getAttribute('aria-selected')==='true','Keyboard tabs');
    $('reset').click();check($('return').disabled,'Initial correction state');$('advance').click();check($('flow-label').textContent.includes('Assessor'),'F to A');$('return').click();check($('flow-title').textContent.includes('Facilitator'),'A returns to F');$('advance').click();$('advance').click();check($('flow-label').textContent.includes('Moderator'),'A to M');$('return').click();check($('flow-title').textContent.includes('Assessor'),'M returns to A');$('advance').click();$('advance').click();check($('advance').disabled,'Completion');$('reset').click();
    for(const filter of document.querySelectorAll('[data-filter]')){
      filter.click();check(filter.getAttribute('aria-pressed')==='true','Gallery filter');
      check($('screen-gallery').children.length===(filter.dataset.filter==='all'?8:2),'Gallery count');
      for(const card of $('screen-gallery').children){await card.querySelector('img').decode();card.click();await $('large-screen').decode();check($('lightbox').open,'Gallery zoom');$('close-lightbox').click();}
    }
    document.querySelector('[data-filter="all"]').click();
    for(const link of document.querySelectorAll('[data-open-journey]')){link.click();check($('tab-'+link.dataset.openJourney).getAttribute('aria-selected')==='true','Journey overview link');}
    for(const img of document.querySelectorAll('.story-card>img'))await img.decode();
    $('tab-facilitator').click();await $('screen').decode();
    check(document.documentElement.scrollWidth<=innerWidth+1,'Horizontal overflow');
    return {screens,width:innerWidth,passed:true};
  })()`});
  if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));console.log(JSON.stringify(result.result.value));
  await call(page,'Runtime.evaluate',{expression:'window.scrollTo(0,0)'});
  const shot=await call(page,'Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(resolve(`deliverables/journey-site-${width}.png`),Buffer.from(shot.data,'base64'));
  if(width===1440){await call(page,'Runtime.evaluate',{expression:"document.getElementById('journeys').scrollIntoView();"});await new Promise(r=>setTimeout(r,800));const shot=await call(page,'Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(resolve('deliverables/journey-site-explorer.png'),Buffer.from(shot.data,'base64'));}
 }
}finally{if(page)page.close();if(browser){await call(browser,'Browser.close');browser.close();}else child.kill();}
