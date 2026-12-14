import assert from 'node:assert/strict';
import { restore9533Summative, assessmentOutcomeSections } from '../src/lib/assessmentSections';
import { parseAssessmentWorkbook, assertSummativeCoverage } from '../src/lib/assessmentWorkbook';
import { assessmentGuideLabel } from '../src/lib/assessmentGuideLabel';
const workbook={title:'Manage conflict',outcomes:[1,2,3].map(so=>({id:`so${so}`,specificOutcome:so,title:`Outcome ${so}`,learningOutcomes:['Criterion'],questions:[{id:`task${so}`,task:so===3?13:so,text:so===3?'Using the system work environment that you identified in question 1 above you are required to Handle and resolve a conflict in the workplace i. State the methods of conflict resolution applicable to the conflicts that you have been observing in the workspace. ii. Conduct a conflict resolution awareness by getting the workplace members to engage in role-play of typical workplace conflict situations.':'Formative task',marks:0}]}))};
const original=JSON.stringify(workbook);
const fixed=restore9533Summative(workbook);
assert.equal(JSON.stringify(workbook),original,'No mutation of stored source');
assert.deepEqual(restore9533Summative(fixed),fixed,'Repair is idempotent');
const sections=assessmentOutcomeSections(fixed);
const summative=sections.filter(o=>o.assessmentSection==='summative').flatMap(o=>o.questions);
assert.deepEqual(summative.map(q=>q.sourceLabel),['Question 1','Question 2','Question 3']);
assert(summative[0].text.includes('i. List the different conflict situations'));
assert(summative[0].text.includes('ii. Identify the reasons'));
assert(summative[1].text.includes('I. Identify the different behaviours'));
assert(summative[1].text.includes('II. State how feelings'));
assert(summative[1].text.includes('III. State the expected responses'));
assert.equal(summative[2].id,'task3','Existing answer identifiers retained');
assert.equal(summative[2].task,13,'Internal task identifier retained while printed question is 3');
assert.equal(summative[2].text,workbook.outcomes[2].questions[0].text,'Existing complete question retained');
assert.equal(new Set(fixed.outcomes.flatMap(o=>o.questions.map(q=>q.id))).size,5);
for(const label of ['Learner Workbook','learner exercise workbook','Assessment Guide']) assert.equal(assessmentGuideLabel(label),'Assessment Instrument');
assert.equal(assessmentGuideLabel('Learner Workbooks'),'Assessment Instruments');
const parsed=parseAssessmentWorkbook(fixed).workbook;
assert.equal(assessmentOutcomeSections(parsed).filter(o=>o.assessmentSection==='summative').length,3);
const source='SUMMATIVE ASSESSMENT\nQuestion 1 (SO 1)\nQuestion 2 (SO 2)\nQuestion 3 (SO 3)';
assertSummativeCoverage(parsed,source);
assert.throws(()=>assertSummativeCoverage(workbook,source),/Question 1 is missing/);
console.log('Passed: instrument labels, all 9533 summative questions and sub-parts, original answers, separate sections, idempotence and missing-question validation.');

const question = (n: number) => ({ id: `q${n}`, task: n + 20, sourceLabel: `Question ${n}`, text: `Original question ${n}`, marks: 5 });
const interleaved = { title: 'Original order', outcomes: [
  { id: 'a', specificOutcome: 1, title: 'A', learningOutcomes: [], questions: [question(3), question(1)] },
  { id: 'b', specificOutcome: 2, title: 'B', learningOutcomes: [], questions: [question(10), question(2)] },
] };
const before = JSON.stringify(interleaved);
for (const assessmentSection of ['formative', 'summative'] as const) {
  const ordered = assessmentOutcomeSections({ ...interleaved, outcomes: interleaved.outcomes.map(o => ({ ...o, assessmentSection })) });
  assert.deepEqual(ordered.flatMap(o => o.questions.map(q => q.sourceLabel)), ['Question 1', 'Question 2', 'Question 3', 'Question 10']);
  assert.deepEqual(ordered.map(o => o.id), ['a', 'b', 'a', 'b'], 'Interleaved outcomes retain their answer namespaces');
  assert(ordered[0].questions[0] === interleaved.outcomes[0].questions[1], 'Question identity is retained');
}
assert.equal(JSON.stringify(interleaved), before, 'Display sorting does not mutate stored questions');
const explicit = { ...interleaved, outcomes: interleaved.outcomes.map((o, i) => ({ ...o, questions: o.questions.map((q, j) => ({ ...q, sourceOrder: i * 2 + j + 1 })) })) };
assert.deepEqual(assessmentOutcomeSections(explicit).flatMap(o => o.questions.map(q => q.id)), ['q3', 'q1', 'q10', 'q2'], 'Source position takes precedence over printed numbering');
assert.deepEqual(parseAssessmentWorkbook(explicit).workbook.outcomes.flatMap(o => o.questions.map(q => q.sourceOrder)), [1, 2, 3, 4], 'Import retains source positions');
const restarted = { ...interleaved, outcomes: interleaved.outcomes.map(o => ({ ...o, questions: [question(1), question(2)] })) };
assert.deepEqual(assessmentOutcomeSections(restarted).map(o => o.id), ['a', 'b'], 'Repeated numbering stays in its original groups');
console.log('Passed: formative and summative source order, interleaved outcomes, numeric labels, preserved answers, repeated numbering and source-position imports.');
