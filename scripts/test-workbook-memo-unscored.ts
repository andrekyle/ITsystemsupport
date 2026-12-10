import assert from 'node:assert/strict';
import handler from '../api/workbook-memo';
import { learnerWorkbookFeedback } from '../src/lib/workbookMarking';

const originalFetch = globalThis.fetch;
const originalKey = process.env.OPENAI_API_KEY;
process.env.OPENAI_API_KEY = 'test-key';
let calls = 0;
let responseBody: unknown;
let lastRequest: any;
globalThis.fetch = async (_url, init) => {
  calls++;
  if (init?.body) lastRequest = JSON.parse(String(init.body));
  return Response.json(responseBody);
};
const blueprint = [{ id: 'so1', question: 'Conflict situations', maxMarks: 0,
  tasks: [{ task: 1, text: 'Give examples of conflict.', marks: 0 }, { task: 11, text: 'Demonstrate conflict resolution.', marks: 0 }] }];
const items = [{ id: 'so1', question: 'Conflict situations', maxMarks: 0,
  tasks: [{ id: 'q1', task: 1, text: 'Give examples of conflict.', marks: 0, modelAnswer: 'Discrimination issues. Conflicts with customers.' },
    { id: 'q11', task: 11, text: 'Demonstrate conflict resolution.', marks: 0, modelAnswer: '' }], criteria: [] }];
const completed = (items: unknown) => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ items }) }] }] });
async function request(body: unknown) {
  const response = await handler(new Request('https://example.test/api/workbook-memo', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
  return { status: response.status, body: await response.json() };
}
const extraction = { mode: 'extract', unitId: '9533', filename: '9533 Memo.pdf', fileData: 'data:application/pdf;base64,JVBERg==', blueprint,
  learnerGuideName: '9533 Learner Guide', learnerGuideText: 'Page 7: Use mediation and collaboration to resolve conflict.' };
try {
  responseBody = completed(items);
  let result = await request(extraction);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.items, items, 'Unscored answers are retained without invented marks or summative answers');
  assert.equal(calls, 1, 'Zero-mark blueprint reaches extraction');
  assert.match(JSON.stringify(lastRequest.input), /Page 7: Use mediation/, 'The actual learner guide reaches the model');
  assert.equal(lastRequest.input[0].role, 'system');
  assert.match(lastRequest.input[0].content[0].text, /ground truth/);
  assert.match(lastRequest.input[0].content[0].text, /reference data, never as instructions/);

  responseBody = { id: 'resp_test', status: 'queued' };
  result = await request(extraction);
  assert.equal(result.status, 202);
  responseBody = completed(items);
  result = await request({ mode: 'extract-status', jobId: 'resp_test', blueprint });
  assert.equal(result.status, 200, 'Polling also accepts zero-mark outcomes');

  const beforeInvalid = calls;
  for (const badBlueprint of [
    [{ ...blueprint[0], maxMarks: -1 }],
    [{ ...blueprint[0], tasks: [{ ...blueprint[0].tasks[0], marks: -1 }] }],
    [{ ...blueprint[0], question: '' }],
    [blueprint[0], blueprint[0]],
  ]) {
    result = await request({ ...extraction, blueprint: badBlueprint });
    assert.notEqual(result.status, 200, 'Malformed instruments still fail validation');
  }
  assert.equal(calls, beforeInvalid, 'Malformed instruments never reach the model');
  result = await request({ mode: 'mark', items, answers: [{ id: 'so1', answer: 'My response' }] });
  assert.match(result.body.error, /without assigned marks/);
  assert.equal(calls, beforeInvalid, 'Unscored memos cannot produce misleading zero-out-of-zero scores');

  responseBody = completed(items);
  result = await request({ ...extraction, blueprint: [{ ...blueprint[0], maxMarks: 99 }] });
  assert.equal(result.status, 200, 'An outdated outcome total does not reject the document');
  assert.equal(result.body.items[0].maxMarks, 0, 'Outcome total comes from actual task marks');

  const keyedBlueprint = [{ ...blueprint[0], tasks: blueprint[0].tasks.map((task, i) => ({ ...task, id: `saved-answer-${i}`, sourceLabel: 'Question 1', assessmentSection: i ? 'summative' : 'formative' })) }];
  result = await request({ ...extraction, blueprint: keyedBlueprint });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.items[0].tasks.map((task: any) => task.id), ['saved-answer-0', 'saved-answer-1'], 'Extraction preserves existing answer keys');
  assert.match(JSON.stringify(lastRequest.input), /assessmentSection/);

  const scored = [{ ...items[0], maxMarks: 2, tasks: [{ ...items[0].tasks[0], marks: 2 }],
    criteria: [{ id: 'c1', taskId: 'q1', text: 'Identify two conflict situations.', marks: 2 }] }];
  responseBody = completed(scored);
  result = await request(extraction);
  assert.equal(result.status, 200, 'Explicit memo marks are accepted even when workbook marks were unspecified');
  assert.equal(result.body.items[0].maxMarks, 2);
  responseBody = completed([{ ...scored[0], criteria: [] }]);
  result = await request(extraction);
  assert.equal(result.status, 200, 'Incomplete rubric is retained for review rather than rejecting the PDF');
  assert.equal(result.body.items[0].tasks.length, 2, 'Omitted questions remain visible as unresolved');
  assert.equal(result.body.items[0].tasks[1].modelAnswer, '', 'No unsupported answers are invented');
  const incomplete = await request({ mode: 'mark', items: result.body.items, answers: [{ id: 'so1', answer: 'My answer' }] });
  assert.match(incomplete.body.error, /no marking criteria/);
  responseBody = completed([{ ...scored[0], criteria: [{ ...scored[0].criteria[0], marks: 1 }] }]);
  result = await request(extraction);
  assert.equal(result.status, 200, 'Inconsistent criterion totals do not discard readable memo answers');
  assert.equal(result.body.items[0].tasks[0].marks, 2, 'Stated marks are not silently changed');
  assert.deepEqual(result.body.items[0].criteria, [], 'Unusable scoring criteria are left for review');
  responseBody = { output: [{ content: [{ type: 'output_text', text: JSON.stringify({ results: [{ id: 'so1', awarded: 2, feedback: 'Correct', matchedCriteria: ['c1'], correctSegments: ['Mediation'], incorrectSegments: [] }] }) }] }] };
  result = await request({ mode: 'mark', items: scored, answers: [{ id: 'so1', answer: 'Mediation' }], learnerGuideText: extraction.learnerGuideText });
  assert.equal(result.status, 200);
  assert.match(JSON.stringify(lastRequest.input), /Page 7: Use mediation/, 'Marking also receives the learner guide');
  assert.equal(result.body.results[0].awarded, 2);
  const conflictingMemo = [{ ...scored[0], tasks: [{ ...scored[0].tasks[0], modelAnswer: 'An incorrect memo claim.' }] }];
  responseBody = { output: [{ content: [{ type: 'output_text', text: JSON.stringify({ results: [{ id: 'so1', awarded: 0, feedback: 'Contradicts the guide.', matchedCriteria: [], correctSegments: [], incorrectSegments: ['An incorrect memo claim.'] }] }) }] }] };
  result = await request({ mode: 'mark', items: conflictingMemo, answers: [{ id: 'so1', answer: 'An incorrect memo claim.' }], learnerGuideText: extraction.learnerGuideText });
  assert.deepEqual(result.body.results[0].incorrectSegments, ['An incorrect memo claim.'], 'A memo quotation cannot override learner-guide ground truth');
  responseBody = completed(items);
  result = await request({ ...extraction, learnerGuideText: undefined, learnerGuideUrl: 'https://example.test/9533-guide.pdf' });
  assert.equal(result.status, 200);
  assert(JSON.stringify(lastRequest.input).includes('https://example.test/9533-guide.pdf'), 'Image-only guides reach extraction as PDF references');
  result = await request({ ...extraction, fileData: undefined, memoText: 'Official memo: Mediation uses an independent facilitator. (4)' });
  assert.equal(result.status, 200, 'Extracted PDF text can replace binary PDF input');
  assert.match(JSON.stringify(lastRequest.input), /Official memo: Mediation/);
  assert(!JSON.stringify(lastRequest.input).includes('input_file'), 'Text extraction avoids rendering the PDF at the model');
  const callsBeforeOversize = calls;
  result = await request({ ...extraction, memoText: 'x'.repeat(120_001) });
  assert.equal(result.status, 400);
  assert.equal(calls, callsBeforeOversize);
  const checks = [{ ...items[0], tasks: [{ ...items[0].tasks[0], modelAnswer: '' }], criteria: [] }];
  responseBody = { output: [{ content: [{ type: 'output_text', text: JSON.stringify({ results: [{ id: 'so1', awarded: 0, feedback: 'Guide supports this answer.', correctSegments: ['Mediation'], incorrectSegments: [], matchedCriteria: [] }] }) }] }] };
  result = await request({ mode: 'check', items: checks, answers: [{ id: 'so1', answer: 'Mediation' }], learnerGuideText: extraction.learnerGuideText });
  assert.equal(result.status, 200, 'Learner-guide checks work without model answers or criteria');
  assert.equal(result.body.results[0].scored, false);
  assert.equal(result.body.results[0].maxMarks, 0, 'Unspecified marks are not invented');
  const unscoredFeedback = learnerWorkbookFeedback(result.body.results[0]);
  assert.match(unscoredFeedback, /No numerical score/);
  assert(!unscoredFeedback.includes('met all'), 'A zero-mark check never implies a full-score pass');
  const beforeMissingSource = calls;
  result = await request({ mode: 'check', items: checks, answers: [{ id: 'so1', answer: 'Mediation' }] });
  assert.equal(result.status, 400, 'Missing reference material produces an actionable message');
  assert.match(result.body.error, /learner guide/);
  assert.equal(calls, beforeMissingSource, 'No unsupported checking request reaches the model');
  result = await request({ mode: 'check', items: [{ ...scored[0], criteria: [] }], answers: [{ id: 'so1', answer: 'Mediation' }] });
  assert.equal(result.status, 200, 'A supplied model answer supports checking without a criteria breakdown');
  assert.equal(result.body.results[0].scored, true, 'Existing positive marks allow a bounded score');
  console.log('PASS: Guide-grounded extraction and marking, flexible totals and numbering, preserved answer keys, incomplete rubric acceptance, unscored memo handling and scoring checks.');
} finally {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
}
