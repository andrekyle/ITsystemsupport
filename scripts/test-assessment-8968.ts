import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { instrument, usesAssessment8968, instrumentAnswerKey } from '../src/lib/assessment8968';
import { buildAssessment8968Html } from '../src/lib/assessment8968Export';
import handler from '../api/check-8968-assessment';

assert(usesAssessment8968('67465', '8968'));
for (const pair of [['48573','8968'], ['67465','8968.1'], ['67465','12433']]) assert(!usesAssessment8968(...pair as [string,string]));
assert.equal(instrument.pages.length,20);
assert.equal(new Set(instrument.fields.map(f=>f.id)).size,instrument.fields.length);
for (const field of instrument.fields) {
  const page=instrument.pages[field.page-1];
  assert(field.width>0&&field.height>0&&field.x>=0&&field.y>=0&&field.x+field.width<=page.width&&field.y+field.height<=page.height,field.id);
}
const pdf=readFileSync('artifacts/8968 - Assessment Instrument.pdf');
assert.equal(createHash('sha256').update(pdf).digest('hex'),instrument.sha256);
const svgs=instrument.pages.map(page=>readFileSync('public'+page.src,'utf8'));
for (const [index, page] of instrument.pages.entries()) {
  const hash=createHash('sha256').update(svgs[index].replace(/\r\n/g,'\n')).digest('hex').slice(0,12);
  assert(page.src.endsWith(`/artwork-${page.number}-${hash}.svg`),'Artwork URLs must change with content, avoiding cached full-page images');
  assert(!/<text\b|id="(?:font|glyph)_/i.test(svgs[index]),'Artwork must not duplicate the HTML text');
}
const html=buildAssessment8968Html(svgs,{[instrumentAnswerKey('a-q2')]:'</textarea><script>alert(1)</script>'});
assert.equal((html.match(/class="paper"/g)||[]).length,20);
assert(html.includes('&lt;/textarea&gt;&lt;script&gt;'));
assert(html.includes('readonly'));
assert(!html.includes('src="/assessments'));
const fonts=instrument.fontCss.replace(/url\("([^"]+)"\)/g,(_,path)=>`url("data:font/ttf;base64,${readFileSync('public'+path).toString('base64')}")`);
writeFileSync('artifacts/67465-8968-assessment.html',buildAssessment8968Html(svgs,{},false,fonts));
assert(html.includes('<table'));assert(html.includes('SECTION A'));assert(html.includes('source-html'));

process.env.SUPABASE_URL='https://supabase.test';process.env.SUPABASE_ANON_KEY='test';process.env.OPENAI_API_KEY='test';
const originalFetch=globalThis.fetch;
let modelCalls=0; let score=4; let modelInput='';
globalThis.fetch=async(input,init)=>{
 if(String(input).includes('/auth/v1/user'))return Response.json({id:'learner'});
 modelCalls++;modelInput=String(init?.body);
 return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({awarded:score,feedback:'Relevant answer with supporting reasons.',correctSegments:['clear diagrams','invented excerpt'],incorrectSegments:[]})}]}]});
};
const request=(body:object,auth=true)=>new Request('https://app.test/api/check-8968-assessment',{method:'POST',headers:auth?{Authorization:'Bearer test'}:{},body:JSON.stringify(body)});
try {
 assert.equal((await handler(request({},false))).status,401);
 assert.equal((await handler(request({qualification:'48573',unit:'8968'}))).status,400);
 assert.equal((await handler(request({qualification:'67465',unit:'8968',questionId:'observed-task'}))).status,400);
 const body={qualification:'67465',unit:'8968',questionId:'a-q4',answer:'Use clear diagrams and visual examples.'};
 assert.equal((await handler(request({...body,answer:''}))).status,422);
 assert.equal((await handler(request({...body,questionId:'sum-q2'}))).status,422);
 assert.equal(modelCalls,0);
 const result=await handler(request(body));assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{correctSegments:['clear diagrams'],incorrectSegments:[],awarded:4,maxMarks:4,feedback:'Relevant answer with supporting reasons.',provisional:true});
 assert(modelInput.includes('No official marking memorandum'));
 score=0;const zero=await (await handler(request(body))).json();assert.deepEqual(zero.correctSegments,[],'Zero marks must never produce correct-answer ticks');
 score=5;assert.equal((await handler(request(body))).status,502);
}finally{globalThis.fetch=originalFetch;}
console.log('Passed: exact source hash, 20 pages, unique field geometry, qualification isolation, editable HTML escaping, authenticated marking, contextual evidence and score limits.');
