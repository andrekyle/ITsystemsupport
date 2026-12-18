import assert from 'node:assert/strict';
import handler from '../api/build-learner-workbook';
import { parseAssessmentWorkbook, questionTextMarks, assessmentQuestionText } from '../src/lib/assessmentWorkbook';

const question = { id: 'repeated', task: 1, text: 'Identify physical components of LAN.', marks: 5 };
const extraction = { title: 'Network assessment', outcomes: [1, 2].map(specificOutcome => ({ id: 'repeated', specificOutcome, title: `Specific outcome ${specificOutcome}`, learningOutcomes: ['Identify resources whose access can be managed.'], questions: [{ ...question }] })) };
const parsed = parseAssessmentWorkbook(extraction);
assert.equal(parsed.renumberedTasks, 1);
assert.deepEqual(parsed.workbook.outcomes.flatMap(outcome => outcome.questions.map(question => question.task)), [1, 2]);
assert.equal(new Set(parsed.workbook.outcomes.flatMap(outcome => outcome.questions.map(question => question.id))).size, 2);
assert.throws(() => parseAssessmentWorkbook({ title: 'Empty', outcomes: [] }), /No assessment activities/);
assert.throws(() => parseAssessmentWorkbook({ ...extraction, outcomes: [{ ...extraction.outcomes[0], questions: [{ ...question, marks: -1 }] }] }), /mark allocation/);
assert.equal(parseAssessmentWorkbook({ ...extraction, outcomes: [{ ...extraction.outcomes[0], questions: [{ ...question, marks: 0 }] }] }).workbook.outcomes[0].questions[0].marks, 0);

const bracketQuestion = '1.1 What is Qualitative data? (2)\n1.2 Outline reasons for using qualitative methods in evaluating\ncomputer information systems (8)';
assert.equal(questionTextMarks(bracketQuestion), 10, 'Wrapped sub-question allocations in the question cell are added');
assert.equal(questionTextMarks('Define data. [2]\nExplain its uses. (8 marks)'), 10);
assert.equal(questionTextMarks(`${bracketQuestion}\nTotal (10)`), 10, 'Printed totals are counted once');
assert.equal(questionTextMarks('Question 1 (SO 1, AC 1-3)\nList two (2) reasons.'), undefined, 'SO/AC references and counts inside sentences are not allocations');
const summative = (marks: unknown, text = bracketQuestion) => ({ ...extraction, outcomes: [{ ...extraction.outcomes[0], assessmentSection: 'summative', questions: [{ ...question, text, marks }] }] });
for (const marks of [0, undefined, null]) {
  assert.equal(parseAssessmentWorkbook(summative(marks), { requireSummativeMarks: true }).workbook.outcomes[0].questions[0].marks, 10);
}
assert.throws(() => parseAssessmentWorkbook(summative(0, 'Explain qualitative data.'), { requireSummativeMarks: true }), /has no mark allocation/);
assert.throws(() => parseAssessmentWorkbook({ ...extraction, outcomes: [{ ...extraction.outcomes[0], questions: [{ ...question, marks: 0 }] }] }, { requireSummativeMarks: true, assessmentSection: 'summative' }), /has no mark allocation/, 'Summative uploads cannot bypass validation through a formative model label');

const clean = (text: string, marks = 5, sourceLabel = '1.') => assessmentQuestionText({ text, marks, sourceLabel, task: 1 });
assert.equal(clean('1. Identify Features Common To Most Operating Systems (5)'), 'Identify Features Common To Most Operating Systems');
assert.equal(clean('2. Identify Types of Operating Systems (10)', 10, '2.'), 'Identify Types of Operating Systems');
assert.equal(clean('Question 1: Describe operating systems. [5 marks]', 5, 'Question 1'), 'Describe operating systems.');
assert.equal(clean('1(a). Explain systems (5)', 5, '1(a)'), 'Explain systems');
assert.equal(clean('List two (2) reasons. (5)'), 'List two (2) reasons.');
assert.equal(clean(bracketQuestion, 10), bracketQuestion, 'Keep sub-question numbering and individual mark allocations');
assert.equal(clean('Explain (see section 5).'), 'Explain (see section 5).');
assert.equal(clean('Use port (80)', 5), 'Use port (80)', 'Do not remove numbers that differ from the total');
assert.equal(clean('Describe systems.'), 'Describe systems.', 'Cleanup is idempotent');
const cleanedImport = parseAssessmentWorkbook({ ...extraction, outcomes: [{ ...extraction.outcomes[0], questions: [{...question, text:'1. Identify features (5)', marks:0}] }] }).workbook.outcomes[0].questions[0];
assert.equal(cleanedImport.text, 'Identify features', 'Imported question wording excludes redundant table values');
assert.equal(cleanedImport.marks, 5, 'Recover marks before cleaning question text');
assert.equal(cleanedImport.task, 1);

const originalFetch = globalThis.fetch;
const env = { ...process.env };
Object.assign(process.env, { OPENAI_API_KEY: 'test-only', SUPABASE_URL: 'https://assessment.example.invalid', SUPABASE_ANON_KEY: 'test-only' });
let allowed = true;
let aiCalls = 0;
let responseWorkbook: unknown = extraction;
globalThis.fetch = async (input, options) => {
  const url = String(input);
  if (url.endsWith('/rpc/can_manage_qualifications')) return Response.json(allowed);
  assert.equal(url, 'https://api.openai.com/v1/responses', 'Permission checks use the Admin qualification RPC');
  aiCalls++;
  const body = JSON.parse(String(options?.body));
  assert.match(body.input[0].content[0].text, /round brackets/, 'Extraction explicitly searches bracketed marks');
  assert.ok(body.input[1].content[0].text.endsWith('FINAL PAGE TASK'), 'Every source page reaches extraction');
  return Response.json({ output: [{ content: [{ type: 'output_text', text: JSON.stringify(responseWorkbook) }] }] });
};
const request = (sourceText = `${'Source assessment question. '.repeat(8)}FINAL PAGE TASK`, token = true, assessmentSection?: string) => new Request('https://app.example.invalid/api/build-learner-workbook', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer test-admin' } : {}) }, body: JSON.stringify({ unit: { us: '114046', title: 'LAN' }, sourceText, assessmentSection, model: 'gpt-4.1-mini' }) });
try {
  let response = await handler(request());
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal((await response.json()).workbook.outcomes.length, 2);
  allowed = false;
  assert.equal((await handler(request())).status, 403);
  assert.equal(aiCalls, 1, 'Denied accounts never call the AI provider');
  allowed = true;
  assert.equal((await handler(request('short'))).status, 422);
  assert.equal((await handler(request('x'.repeat(220_001)))).status, 413, 'Oversized input is rejected instead of silently truncated');
  assert.equal((await handler(request(undefined, false))).status, 401);
  responseWorkbook = summative(0);
  response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).workbook.outcomes[0].questions[0].marks, 10, 'API recovers marks when model returns zero');
  responseWorkbook = summative(0, 'Explain qualitative data.');
  response = await handler(request());
  assert.equal(response.status, 422, 'Unmarked summative cannot be offered for publication');
  assert.match((await response.json()).error, /has no mark allocation/);
  responseWorkbook = { ...extraction, outcomes: [{ ...extraction.outcomes[0], questions: [{ ...question, marks: 0 }] }] };
  assert.equal((await handler(request(undefined, true, 'summative'))).status, 422, 'Explicit summative uploads require marks even when model labels are missing');
  responseWorkbook = { title: 'Incomplete', outcomes: [] };
  assert.equal((await handler(request())).status, 422, 'Incomplete generation is never offered for publication');
  console.log('PASS: Admin generation permission, denied accounts, full source, unique task/answer keys, bracketed marks, summative mark enforcement, incomplete output and source limits.');
} finally {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
  Object.assign(process.env, env);
}
