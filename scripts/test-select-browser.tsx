import { createRoot } from 'react-dom/client';
import { Select } from '../src/components/Select';
import '../src/design-system.css';
import '../src/lib/appTooltips';
const tick=()=>new Promise(r=>setTimeout(r,40));
function assert(value:unknown,message:string):asserts value {if(!value)throw Error(message)}
async function test(){
 document.documentElement.dataset.theme='light';
 const options=Array.from({length:80},(_,i)=>({value:String(i),label:`Qualification ${i+1}`,hint:'Module and unit standards'}));
 createRoot(document.getElementById('fixture')!).render(<Select value="65" options={options} onChange={value=>document.body.dataset.selected=value} ariaLabel="Qualification"/>);
 await tick();
 const button=document.querySelector<HTMLButtonElement>('.nice-select-btn')!;
 button.click();await tick();
 const panel=document.querySelector<HTMLElement>('[role=listbox]')!;
 assert(panel.scrollHeight>panel.clientHeight,'Long list is scrollable');
 assert(panel.scrollTop>0,'Selected option is visible when opening');
 assert(document.getElementById(button.getAttribute('aria-activedescendant')!)?.getAttribute('data-idx')==='65','Combobox announces the active option');
 assert(getComputedStyle(panel).animationName==='none','Frequent dropdown interaction has no entrance animation');
 panel.scrollTop=250;await tick();
 // Moving the pointer as items pass beneath it must not reveal an offscreen item.
 panel.querySelector('[data-idx="65"]')!.dispatchEvent(new PointerEvent('pointermove',{bubbles:true}));await tick();
 assert(Math.abs(panel.scrollTop-250)<2,'Pointer hover does not pull the list back down');
 panel.scrollTop=0;await tick();
 panel.querySelector('[data-idx="64"]')!.dispatchEvent(new PointerEvent('pointermove',{bubbles:true}));await tick();
 assert(panel.scrollTop===0,'User can scroll back to the first option');
 assert(window.scrollY===0,'Opening dropdown never scrolls the page');
 for(const theme of ['light','dark']){
   document.documentElement.dataset.theme=theme;await tick();
   const option=panel.querySelector<HTMLElement>('[role=option]')!;
   for(const property of ['fontFamily','fontSize','lineHeight','letterSpacing'] as const){
     assert(getComputedStyle(button)[property]===getComputedStyle(option)[property],`${theme}: option and trigger share ${property}`);
   }
   assert(getComputedStyle(panel).backgroundColor!=='rgba(0, 0, 0, 0)',`${theme}: themed popup surface`);
 }
 button.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));await tick();
 assert(panel.scrollTop>250,'Keyboard End scrolls to the last item');
 button.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));await tick();
 assert(panel.scrollTop<10,'Keyboard Home scrolls back to the first item');
 assert(document.getElementById(button.getAttribute('aria-activedescendant')!)?.getAttribute('data-idx')==='0','Keyboard navigation updates the announced option');
 button.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();
 assert(document.body.dataset.selected==='0','Keyboard selection still works');
 assert(!document.querySelector('[role=listbox]'),'Selection closes the dropdown');
 const first=document.createElement('button');
 const second=document.createElement('button');
 first.dataset.appTooltip='First action';second.dataset.appTooltip='Second action';
 first.setAttribute('aria-describedby','existing-description');
 document.body.append(first,second);
 const tooltip=document.getElementById('app-tooltip')!;
 first.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));await tick();
 assert(tooltip.hidden,'Initial tooltip waits before appearing');
 await new Promise(r=>setTimeout(r,380));
 assert(!tooltip.hidden && tooltip.textContent==='First action','Initial tooltip appears after delay');
 first.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:second}));
 second.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));await tick();
 assert(!tooltip.hidden && tooltip.textContent==='Second action','Adjacent tooltip appears immediately');
 assert(first.getAttribute('aria-describedby')==='existing-description','Tooltip preserves existing accessible descriptions');
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 assert(tooltip.hidden,'Escape dismisses tooltip');
 await new Promise(r=>setTimeout(r,550));
 first.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'touch'}));await tick();
 assert(tooltip.hidden,'Touch does not show hover tooltips');
 first.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));await tick();
 assert(!tooltip.hidden,'Keyboard focus shows tooltip immediately');
 const constrained=document.createElement('div');
 constrained.style.cssText='position:fixed;right:16px;bottom:32px;width:260px;z-index:1000';
 document.body.append(constrained);
 createRoot(constrained).render(<Select value="0" options={options} onChange={value=>document.body.dataset.viewportSelected=value} ariaLabel="Viewport qualification" fitViewport/>);
 await tick();constrained.querySelector<HTMLButtonElement>('button')!.click();await tick();
 const fitted=constrained.querySelector<HTMLElement>('[role=listbox]')!;
 const fittedBounds=fitted.getBoundingClientRect();
 assert(fittedBounds.top>=0 && fittedBounds.bottom<=innerHeight,'Qualification popup fits the viewport');
 assert(fittedBounds.bottom<=constrained.getBoundingClientRect().top,'Qualification popup opens upward near screen bottom');
 fitted.scrollTop=fitted.scrollHeight;await tick();
 const last=fitted.querySelector<HTMLElement>('[data-idx="79"]')!;
 assert(last.getBoundingClientRect().bottom<=fitted.getBoundingClientRect().bottom,'Last qualification is reachable');
 last.click();await tick();
 assert(document.body.dataset.viewportSelected==='79','Last qualification can be selected');
 document.body.dataset.result='passed';document.getElementById('result')!.textContent='PASS: upward scrolling, pointer hover, keyboard navigation, page scroll stability, and matching dropdown typography in light/dark themes.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=String(error)});
