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
 const check=(v,m)=>{if(!v)throw Error(m);};const $=id=>document.getElementById(id);
 check(!document.querySelector('.topbar'),'Top bar removed');check(!document.querySelector('h1'),'Page heading removed');
 for(let i=0;i<13;i++){await $('screen').decode();check($('screen').naturalWidth>=1600,'High resolution image');$('enlarge').click();await $('large-screen').decode();check($('download-screen').href===$('screen').src,'Download image');$('close-lightbox').click();if(i<12)$('next').click();}
 check($('next').disabled,'Last slide');$('previous').click();check(!$('next').disabled,'Previous');
 check(!document.querySelector('.dock'),'Navigation bar removed');
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));check($('statement').textContent==='What we offer','Offer opening');
 check($('enlarge').hidden,'Opening screenshot removed');for(const card of document.querySelectorAll('[data-offer]')){await card.querySelector('img').decode();check(card.querySelector('img').src.includes('photo-'),'Real photographs used');check(card.querySelector('img').naturalWidth>=2400,'High resolution photography');card.click();await $('large-screen').decode();check($('lightbox').open,'Offer imagery enlarges');$('close-lightbox').click();}check(document.documentElement.scrollWidth<=innerWidth+1,'Opening fits');for(let i=0;i<11;i++)$('next').click();
 $('reset').click();check($('return').disabled,'Initial return');$('advance').click();check($('flow-status').textContent.includes('Assessor'),'F to A');$('return').click();check($('flow-status').textContent.includes('Facilitator'),'Correction');$('advance').click();$('advance').click();check($('flow-status').textContent.includes('Moderator'),'A to M');$('advance').click();check($('advance').disabled,'Completion');$('reset').click();
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));check($('previous').disabled,'Keyboard Home');document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));check(!$('previous').disabled,'Keyboard next');check($('statement').textContent==='Your investment. Your programme. Full visibility.','Business value is second');check($('points').textContent.includes('B-BBEE'),'Verification documents included');
 await $('screen').decode();check(document.documentElement.scrollWidth<=innerWidth+1,'No horizontal overflow');
 const before=$('statement').textContent;$('edit-page').click();$('edit-title').value='Client pitch edited';document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));check($('statement').textContent===before,'Editing blocks slide navigation');$('page-form').requestSubmit();check($('statement').textContent==='Client pitch edited','Edit saved');check(JSON.parse(localStorage.getItem('itss-pitch-pages-v1')).some(s=>s.title==='Client pitch edited'),'Edit persisted');$('undo-page').click();check($('statement').textContent===before,'Edit undo');$('delete-page').click();$('cancel-delete').click();check($('statement').textContent===before,'Delete cancellation');$('delete-page').click();$('confirm-delete').click();check(JSON.parse(localStorage.getItem('itss-pitch-pages-v1')).length===12,'Delete persisted');$('undo-page').click();check(JSON.parse(localStorage.getItem('itss-pitch-pages-v1')).length===13,'Delete undo');localStorage.removeItem('itss-pitch-pages-v1');
 return {passed:true,slides:13,width:innerWidth};})()`});
  if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));console.log(JSON.stringify(result.result.value));
  await call(page,'Runtime.evaluate',{expression:"document.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));window.scrollTo(0,0)"});
  const shot=await call(page,'Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(resolve(`deliverables/journey-site-${width}.png`),Buffer.from(shot.data,'base64'));
  if(width===1440){await call(page,'Runtime.evaluate',{expression:"document.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));document.getElementById('next').click();"});await new Promise(r=>setTimeout(r,800));const shot=await call(page,'Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync(resolve('deliverables/journey-site-explorer.png'),Buffer.from(shot.data,'base64'));}
 }
}finally{if(page)page.close();if(browser){await call(browser,'Browser.close');browser.close();}else child.kill();}
