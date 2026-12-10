import { createRoot } from 'react-dom/client';
import { TemplateLearnerWorkbook } from '../src/components/TemplateLearnerWorkbook';
import { restore9533Summative } from '../src/lib/assessmentSections';
import '../src/styles.css';
const workbook=restore9533Summative({title:'Manage conflict',outcomes:[{id:'so3',specificOutcome:3,title:'Resolve conflict',learningOutcomes:['Resolve conflict'],questions:[{id:'task13',task:13,marks:0,text:'Using the system work environment that you identified in question 1 above, handle and resolve conflict in the workplace.'}]}]});
const assert=(ok:unknown,message:string)=>{if(!ok)throw Error(message);};
for (const outcome of workbook.outcomes) for (const question of outcome.questions) {
 question.sourceLabel = `${question.sourceLabel} (SO ${outcome.specificOutcome}, AC 1, AC 3)`;
}
async function test(){
 createRoot(document.getElementById('fixture')!).render(<TemplateLearnerWorkbook workbook={workbook} unit={{us:'9533',title:'Manage conflict',nqf:3,credits:3} as any} profile={{id:'learner',name:'Learner',role:'Learner'} as any} memoItems={[]} values={{'learner-workbook.so3.task13.answer':'Existing learner response'}} onChange={()=>{}} onSave={async()=>{}}/>);
 await new Promise(resolve=>setTimeout(resolve,150));
 const body=document.getElementById('fixture')!;
 assert(body.querySelector('.lw-cover aside')?.textContent==='ASSESSMENT INSTRUMENT','Correct cover name');
 assert(body.querySelectorAll('.assessment-section-heading').length===1,'One distinct summative heading');
 const rows=[...body.querySelectorAll('.lw-question tbody tr')];
 assert(rows.length===3,'All three summative questions rendered');
 assert(rows.map(row=>row.querySelector('td')?.textContent).join(',')==='Question 1,Question 2,Question 3','Printed question numbering and order');
 assert(rows.every(row=>getComputedStyle(row.querySelector('td')!).whiteSpace==='nowrap'),'Task labels remain on one line');
 assert(body.textContent?.includes('III. State the expected responses'),'Final sub-question rendered');
 assert([...body.querySelectorAll('textarea')].some(area=>area.value==='Existing learner response'),'Existing answers survive regrouping');
 assert(body.textContent?.includes('Answer the following questions'),'Section instruction retained');
 document.body.dataset.result='passed';document.getElementById('result')!.textContent='Passed: Assessment Instrument cover, distinct summative section, all questions in order, all sub-parts and existing learner answers.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=error.stack;});
