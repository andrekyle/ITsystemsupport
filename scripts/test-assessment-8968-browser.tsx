import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Assessment8968 } from '../src/components/Assessment8968';
import { instrumentAnswerKey } from '../src/lib/assessment8968';
import '../src/styles.css';
const tick=()=>new Promise(resolve=>setTimeout(resolve,100));
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error(message);};
let saved=0;let payload:any;
window.fetch=async(input,init)=>{
 if(String(input).includes('/api/check-8968')){payload=JSON.parse(String(init?.body));return Response.json({awarded:3,maxMarks:4,feedback:'Good examples.',provisional:true});}
 return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="595" height="842"><rect width="595" height="842" fill="white"/></svg>');
};
function Fixture(){const [values,setValues]=useState<Record<string,string|boolean>>({[instrumentAnswerKey('a-q4')]:'Use diagrams.'});return <Assessment8968 profile={{id:'test',role:'Learner',name:'Test'} as any} values={values} onChange={(k,v)=>setValues(old=>({...old,[k]:v}))} onSave={async()=>{saved++;}}/>;}
async function test(){
 createRoot(document.getElementById('fixture')!).render(<Fixture/>);await tick();await tick();
 const select=document.querySelector<HTMLSelectElement>('select')!;
 assert(select.options.length===20,'20 original pages');
 const page=async(n:number)=>{select.value=String(n);select.dispatchEvent(new Event('change',{bubbles:true}));await tick();};
 const input=(area:HTMLTextAreaElement,value:string)=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,value);area.dispatchEvent(new Event('input',{bubbles:true}));};
 await page(4);assert(document.querySelectorAll('.instrument-field').length===3,'Three original motivation cells');
 input(document.querySelector('.instrument-field')!,'My motivation');await tick();await page(5);await page(4);
 assert((document.querySelector('.instrument-field') as HTMLTextAreaElement).value==='My motivation','Answers retained between pages');
 await page(8);assert([...document.querySelectorAll<HTMLTextAreaElement>('.instrument-field')].every(f=>f.readOnly),'Learners cannot edit assessor fields');
 await page(6);(document.querySelector('.instrument-response button') as HTMLButtonElement).click();await tick();await tick();
 assert(saved===1,'Save before checking');assert(payload.qualification==='67465'&&payload.unit==='8968','Scoped marking request');
 assert(document.querySelector('.instrument-feedback')?.textContent?.includes('3/4'),'AI score shown');
 input(document.querySelector('.instrument-response textarea')!,'Changed answer');await tick();
 assert(!document.querySelector('.instrument-feedback'),'Old mark hidden after edit');
 assert(document.querySelector('.instrument-response')?.textContent?.includes('Check again'),'Recheck offered');
 document.body.dataset.result='passed';document.getElementById('result')!.textContent='Passed: page navigation, persistent answers, assessor restrictions, scoped marking, save before marking and stale feedback.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=error.stack;});
