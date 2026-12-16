import pptxgen from 'pptxgenjs';
import fs from 'node:fs';
import path from 'node:path';
const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'ITSS Learn';
pptx.title = 'ITSS Learn — Four connected journeys';
pptx.subject = 'Visual client overview of facilitator, learner, portal and assessment journeys';
pptx.lang = 'en-ZA';
pptx.theme = { headFontFace: 'Aptos Display', bodyFontFace: 'Aptos', lang: 'en-ZA' };
const C = { navy:'102C46', blue:'0F6CBD', teal:'087E83', pale:'EFF5FA', grey:'5C7083', white:'FFFFFF' };
const assets = path.resolve('deliverables/journey-images');
const bounds = [];
function txt(s,t,x,y,w,h,size=22,color=C.navy,extra={}) {
  bounds.push({x,y,w,h});
  s.addText(t,{x,y,w,h,fontFace:'Aptos',fontSize:size,color,margin:0,valign:'mid',...extra});
}
function box(s,x,y,w,h,color=C.pale) { s.addShape(pptx.ShapeType.roundRect,{x,y,w,h,radius:.15,rectRadius:.15,line:{transparency:100},fill:{color}}); }
function img(s,key,x,y,w,h) {
  const file=path.join(assets,key+'.png');
  bounds.push({x,y,w,h});
  s.addImage({path:file,x,y,w,h,sizing:{type:'cover',w,h}});
}
function slide(kicker,title,notes) {
  const s=pptx.addSlide(); s.background={color:C.white};
  txt(s,kicker.toUpperCase(),.6,.35,12,.28,12,C.blue,{bold:true,charSpacing:2});
  txt(s,title,.6,.88,12.1,.86,34,C.navy,{bold:true});
  txt(s,'ITSS LEARN  /  CLIENT OVERVIEW',.6,7.08,10,.18,10,C.grey);
  txt(s,String(pptx._slides.length).padStart(2,'0'),12.1,7.03,.6,.25,11,C.grey,{align:'right'});
  s.addNotes(notes+' Illustrations are conceptual scenes, not screenshots of the product or actual client participants.');
  return s;
}
function strip(s,items,y=6.15) {
  const gap=.18,w=(12.13-(items.length-1)*gap)/items.length;
  items.forEach((t,i)=>{const x=.6+i*(w+gap);box(s,x,y,w,.61);txt(s,t,x+.12,y+.1,w-.24,.39,18,C.blue,{bold:true,align:'center'});});
}
function steps(s,items,x=7.65) {
  items.forEach(([title,body],i)=>{
    const y=2.08+i*1.03;
    box(s,x,y,.45,.45,C.blue);txt(s,String(i+1),x,y+.02,.45,.38,18,C.white,{bold:true,align:'center'});
    txt(s,title,x+.65,y-.02,4.35,.4,24,C.navy,{bold:true});
    txt(s,body,x+.65,y+.43,4.35,.47,18,C.grey);
  });
}
{
 const s=slide('The connected programme','One programme. Four connected journeys.', 'Introduce the four journeys as an integrated client experience. The deck is designed for an 8–10 minute discussion.');
 img(s,'facilitator',.6,1.94,7.65,4.65);
 txt(s,'Learning.\nEvidence.\nConfidence.',8.65,2.2,4.05,2.05,38,C.navy,{bold:true});
 txt(s,'A visual introduction to the people and processes behind your programme.',8.65,4.65,3.95,1.16,23,C.grey);
}
{
 const s=slide('The big picture','Four journeys. One connected programme.', 'Facilitators guide delivery and support. Learners complete activities and build evidence. Assessment teams review evidence and decisions. Clients view published programme information; the client is not another assessment approval stage.');
 const cards=[['facilitator','Facilitator','Guide & support'],['learner','Learner','Learn & submit'],['client','Client portal','View & follow up'],['assessment','Assessment','Review & confirm']];
 cards.forEach(([key,title,caption],i)=>{const x=.6+i*3.08;img(s,key,x,2.5,2.89,1.8);txt(s,title,x,4.65,2.89,.4,24,C.navy,{bold:true});txt(s,caption,x,5.28,2.89,.4,19,C.grey);});
}
{
 const s=slide('01 / Facilitator journey','Guide learning. Keep the programme moving.', 'Prepare the assigned programme and activities, deliver sessions and record attendance, monitor learner progress and support needs, and prepare available evidence for the assigned assessor. Assessment decisions remain with the assessor.');
 img(s,'facilitator',.6,1.96,6.62,3.96);
 steps(s,[['Prepare','Organise the programme and activities.'],['Deliver','Guide sessions and record attendance.'],['Support','Monitor progress and follow up.'],['Hand over','Prepare evidence for assessment.']]);
 strip(s,['Clear ownership','Learner support','Evidence readiness']);
}
{
 const s=slide('02 / Learner journey','Learn. Practise. Show what you can do.', 'Learners access the assigned programme and learning resources, complete activities, build and submit evidence, then act on feedback. Submission is not the same as competence; assessment and moderation are distinct stages.');
 img(s,'learner',.6,1.96,6.62,3.96);
 steps(s,[['Get started','Access the assigned programme.'],['Learn & practise','Use materials and complete activities.'],['Submit evidence','Build a portfolio of completed work.'],['Act on feedback','Review and address corrections.']]);
 strip(s,['Clear next steps','Visible work','Constructive feedback']);
}
{
 const s=slide('03 / Client portal','Your programme, brought into view.', 'The portal provides a published view of the cohort and qualification information, recorded progress and available attendance, shared documents and reports. The AI assistant helps summarise published records. Access depends on available and published data. The illustration is conceptual, not an actual product screenshot.');
 img(s,'client',.6,1.96,6.62,3.96);
 steps(s,[['Programme overview','Published cohort and qualifications.'],['Progress visibility','Recorded activity and attendance.'],['Documents & reports','Shared programme information.'],['AI assistance','Questions about published records.']]);
 strip(s,['Shared information','Informed conversations','Focused follow-up']);
}
{
 const s=slide('04 / Assessment journey','Facilitator → Assessor → Moderator', 'The facilitator prepares and submits learner evidence. The assessor reviews evidence, records assessment outcomes and signs off before sending to moderation. The moderator reviews assessment decisions and confirms or returns them. Internal moderation completion does not itself promise external certification.');
 img(s,'assessment',.6,1.96,6.62,3.96);
 [['F','Facilitator','Prepare & submit evidence'],['A','Assessor','Assess & record decisions'],['M','Moderator','Review & confirm decisions']].forEach(([letter,role,desc],i)=>{
   const x=7.65,y=1.96+i*1.45;box(s,x,y,5.08,1.2);txt(s,letter,x+.18,y+.18,.6,.6,36,C.blue,{bold:true});txt(s,role,x+.98,y+.13,3.8,.4,25,C.navy,{bold:true});txt(s,desc,x+.98,y+.66,3.8,.36,18,C.grey);
   if(i<2)txt(s,'↓',x+2.3,y+1.19,.5,.26,18,C.blue,{bold:true,align:'center'});
 });
}
{
 const s=slide('Assessment / Feedback loop','Feedback sends work to the right person.', 'An assessor can return work to the facilitator with a correction note. A moderator can return work to the assessor with a correction note. The responsible person addresses feedback and resubmits for review. The workflow retains ownership and a recorded history of actions.');
 img(s,'assessment',.6,1.96,6.45,3.96);
 [['A → F','Assessor to Facilitator','Resolve evidence gaps.'],['M → A','Moderator to Assessor','Address review feedback.']].forEach(([route,role,desc],i)=>{const y=2.14+i*1.9;box(s,7.45,y,5.28,1.58);txt(s,route,7.7,y+.13,4.8,.5,30,C.blue,{bold:true});txt(s,role,7.7,y+.75,4.8,.36,21,C.navy,{bold:true});txt(s,desc,7.7,y+1.17,4.8,.28,18,C.grey);});
 strip(s,['Feedback','Correction','Resubmission','Review']);
}
{
 const s=slide('The client outcome','Clear responsibilities. Informed oversight.', 'Close with practical value: defined responsibilities, visible work and feedback, and published programme information for client conversations. Suggested next step: demonstrate one learner moving through learning, assessment and moderation in a representative cohort.');
 [['facilitator','Clear responsibilities'],['learner','Visible work & feedback'],['client','Informed oversight']].forEach(([key,label],i)=>{const x=.6+i*4.13;img(s,key,x,2.04,3.87,3.08);txt(s,label,x,5.34,3.87,.7,25,C.navy,{bold:true});});
 txt(s,'Next: follow one learner from learning to moderation.',.6,6.28,12.13,.5,23,C.blue,{bold:true});
}
for(const b of bounds)if(b.x<0||b.y<0||b.x+b.w>13.34||b.y+b.h>7.5)throw Error('Content outside slide');
const out=path.resolve('deliverables/ITSS-Learn-Client-Journeys-Visual.pptx');
await pptx.writeFile({fileName:out});
console.log(`Created ${pptx._slides.length} slides: ${out}`);
