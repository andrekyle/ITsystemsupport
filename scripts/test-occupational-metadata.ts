import assert from 'node:assert/strict';
import handler from '../api/occupational-metadata';
import { readOccupationalModuleRows, saqaQualificationUrl, saqaRecordText } from '../src/lib/occupationalMetadata';
import { completeQualificationMetadata } from '../src/lib/completeQualificationMetadata';
import { packCourseDetails, type QualificationDraft } from '../src/lib/qualificationPack';
import { createCourse } from '../src/data/courses';
import { normalizeOccupationalModuleCode } from '../src/lib/saqaCodes';

process.env.OPENAI_API_KEY = 'test';
process.env.SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_ANON_KEY = 'test';
const sourceUrl = 'https://allqs.saqa.org.za/showQualification.php?id=118741';
const codes = ['242101-000-00-KM-01', '242101-000-00-KM-12', '242101-000-00-KM-16', '242101-000-00-PM-01', '242101-000-00-WM-01'];
const record = `<html><body>SAQA QUAL ID 118741 Occupational Certificate: Small Business Consultant
MINIMUM CREDITS 244 NQF LEVEL NQF Level 05. The curriculum title and code are Small Business Consultant: 242101-000-00-00.
QUALIFICATION RULES
242101-000-00-KM-01, Regulatory and Legislative Framework, Level 5, 5 Credits.
242101-000-00- KM12, Business Appraisal, Level 5, 5 Credits.
2421000-00-00- KM-16, Strategies for Behaviour Change and Coaching, Level 5, 3 Credits.
242101-000-00-PM-01, Evaluate Personal Capability for Performing Business Consulting Services, Level 5, 8 Credits.
242101-000-00-WM-01, Procedures to Evaluate Personal Capability for Performing Business Consulting Services, Level 5, 10 Credits.
EXIT LEVEL OUTCOMES Appraise personal capabilities for performing business consulting. ASSOCIATED ASSESSMENT CRITERIA Assess current skills and competencies.</body></html>`;
const q = { saqaId: '118741', title: 'Occupational Certificate: Small Business Consultant', nqfLevel: 5, credits: 244, description: 'Business consulting skills.' };
const suggestions = (requested = codes) => ({ qualification: q, units: requested.map(us => ({ us, description: 'Apply the module in business consulting.', outcomes: ['Apply the relevant business consulting principles.'] })) });
const parsed = readOccupationalModuleRows(saqaRecordText(record), codes);
for (const kind of ['KM', 'PM', 'WM']) for (const suffix of ['12', '13']) {
  assert.equal(normalizeOccupationalModuleCode(`242101-000-00- ${kind}${suffix}`), `242101-000-00-${kind}-${suffix}`);
}
assert.equal(normalizeOccupationalModuleCode('2421000-00-00-KM16'), null, 'Never normalize a different curriculum prefix');
assert.equal(parsed[1].title, 'Business Appraisal', 'SAQA KM12 matches the KM-12 learning tile');
assert.equal(parsed[1].sourceCode, '242101-000-00- KM12', 'Keep the printed source spelling');
assert.deepEqual(parsed.map(unit => unit.credits), [5, 5, 3, 8, 10]);
assert.equal(parsed[2].sourceCode, '2421000-00-00- KM-16', 'Retain the malformed printed code for review');
assert.throws(() => readOccupationalModuleRows(saqaRecordText(record), ['242101-000-00-KM-99']), /unambiguous/);
for (const url of ['http://allqs.saqa.org.za/showQualification.php?id=118741', 'https://evil.invalid/?id=118741', 'https://allqs.saqa.org.za.evil.invalid/showQualification.php?id=118741', 'https://allqs.saqa.org.za/showQualification.php?id=0', 'https://allqs.saqa.org.za:999/showQualification.php?id=118741']) assert.equal(saqaQualificationUrl(url), null);
assert.equal(saqaQualificationUrl('https://regqs.saqa.org.za/viewQualification.php?id=118741'), sourceUrl);

const originalFetch = globalThis.fetch;
let mode = 'valid'; let searchCalls = 0; let extractionCalls = 0; let recordCalls = 0;
const mirrorUrl = 'https://regqs.saqa.org.za/viewQualification.php?id=118741';
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.endsWith('/rpc/can_manage_qualifications')) return Response.json(mode !== 'forbidden');
  if (url.endsWith('/v1/responses')) {
    searchCalls++;
    const body = JSON.parse(String(init?.body));
    if (body.model === 'gpt-4.1-mini') {
      assert.equal(body.tools[0].filters, undefined, 'GPT-4 search must omit unsupported filters');
      assert.equal(body.include, undefined, 'GPT-4 search uses citations instead of complete source lists');
    } else assert.deepEqual(body.tools[0].filters.allowed_domains, ['saqa.org.za']);
    assert.equal(body.tool_choice, 'required');
    if (body.model === 'gpt-4.1-mini') return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'SAQA record', annotations: [{ type: 'url_citation', url: mode === 'unsafe' ? 'https://evil.invalid/showQualification.php?id=118741' : sourceUrl }] }] }] });
    return Response.json({ output: [{ type: 'web_search_call', action: { sources: [{ url: mode === 'unsafe' ? 'https://evil.invalid/showQualification.php?id=118741' : sourceUrl }] } }] });
  }
  if (url.endsWith('?id=242101')) return new Response('A different qualification record.');
  if (url === sourceUrl || url === mirrorUrl) {
    recordCalls++;
    if (mode === 'redirect' && url === sourceUrl) return new Response(null, {status: 302, headers: {location: mirrorUrl}});
    if (mode === 'unsafe-redirect') return new Response(null, {status: 302, headers: {location: 'https://evil.invalid/?id=118741'}});
    if (mode === 'mirror' && url === sourceUrl || mode === 'retry' && recordCalls <= 2 || mode === 'unavailable') throw new Error('Connection timed out');
    assert.equal(init?.redirect, 'manual');
    return new Response(mode === 'wrong-record' ? record.replaceAll('242101', '999999') : record);
  }
  if (url.endsWith('/v1/chat/completions')) {
    extractionCalls++;
    const body = JSON.parse(String(init?.body));
    assert.match(body.messages[1].content, /QUALIFICATION RULES/);
    const result = suggestions(JSON.parse(body.messages[1].content).modules.map((module: any) => module.us));
    assert.deepEqual(body.response_format.json_schema.schema.properties.units.items.properties.us.enum, result.units.map(unit => unit.us), 'AI response schema restricts codes to the requested verified modules');
    const repairing = body.response_format.json_schema.name === 'occupational_suggestions';
    if (mode === 'undashed') result.units.forEach(unit => { unit.us = unit.us.replace(/-(KM|PM|WM)-/, '- $1'); });
    if (['incomplete-once', 'incomplete-always', 'bad-repair'].includes(mode)) {
      if (!repairing || mode === 'incomplete-always') { result.units[0].description = ''; result.units[0].outcomes = []; }
      if (repairing) {
        assert.equal(result.units.length, 1, 'Retry only the incomplete module');
        if (mode === 'bad-repair') result.units[0].us = '999999-000-00-KM-01';
      }
    }
    if (mode === 'printed-code') result.units.forEach(unit => { if(unit.us === codes[2]) unit.us = '2421000-00-00- KM-16'; });
    if (mode === 'unexpected-once' && !repairing) result.units[0].us = '999999-000-00-KM-01';
    if (mode === 'missing-module' && !repairing) result.units.pop();
    if (mode === 'duplicate' && !repairing) result.units[1].us = result.units[0].us;
    if (mode === 'wrong-id') result.qualification = { ...q, saqaId: '999999' };
    return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
  }
  throw Error(`Unexpected URL: ${url}`);
};
const request = (body: unknown = { codes }, signed = true) => new Request('https://example.invalid/api/occupational-metadata', {
  method: 'POST', headers: signed ? { Authorization: 'Bearer test' } : {}, body: JSON.stringify(body),
});
try {
  assert.equal((await handler(request({ codes }, false))).status, 401);
  mode = 'forbidden'; assert.equal((await handler(request())).status, 403);
  mode = 'valid';
  for (const body of [{ codes: [] }, { codes: ['12345'] }, { codes: [codes[0], codes[0]] }, { codes, qualificationId: 'https://evil.invalid' }, { codes: [codes[0], '999999-000-00-KM-01'] }]) assert.equal((await handler(request(body))).status, 400);
  assert.equal(searchCalls, 0);
  const result = await (await handler(request())).json();
  assert.equal(result.sourceUrl, sourceUrl);
  assert.deepEqual(result.units.map((unit: any) => unit.us), codes);
  assert.equal(result.units[2].credits, 3, 'Registration facts come from the SAQA row');
  assert.equal(result.units[0].title, 'Regulatory and Legislative Framework');
  mode = 'undashed';
  const undashed = await (await handler(request())).json();
  assert.deepEqual(undashed.units?.map((unit: any) => unit.us), codes, 'AI codes without the final dash map to exact requested tiles');
  assert.equal(undashed.units[1].title, 'Business Appraisal');
  for (mode of ['printed-code', 'unexpected-once', 'missing-module', 'duplicate']) {
    const recovered = await (await handler(request())).json();
    assert.deepEqual(recovered.units?.map((unit: any) => unit.us), codes, mode + ' preserves the exact official module list');
  }
  mode = 'incomplete-once';
  const beforeRepair = extractionCalls;
  const repaired = await (await handler(request())).json();
  assert.equal(repaired.units?.length, codes.length, 'Incomplete descriptions/outcomes recover automatically');
  assert.equal(repaired.units[0].credits, 5, 'Repair preserves official credits');
  assert.equal(extractionCalls - beforeRepair, 2, 'Only one targeted retry');
  for (mode of ['incomplete-always', 'bad-repair']) assert.match((await (await handler(request())).json()).error, /after an automatic retry/);
  mode = 'valid';
  process.env.OPENAI_SAQA_SEARCH_MODEL = 'gpt-5-mini';
  try { assert.equal((await (await handler(request())).json()).sourceUrl, sourceUrl, 'Modern search retains domain filters and source lists'); }
  finally { delete process.env.OPENAI_SAQA_SEARCH_MODEL; }
  const before = searchCalls;
  assert.equal((await (await handler(request({ codes, qualificationId: '118741' }))).json()).qualification.saqaId, '118741');
  assert.equal(searchCalls, before, 'Known parent ID avoids repeated discovery');
  const recovered = await (await handler(request({ codes, qualificationId: '242101' }))).json();
  assert.equal(recovered.qualification.saqaId, '118741', 'An incorrect extracted parent ID falls back to verified curriculum discovery');
  for (mode of ['mirror', 'redirect', 'retry']) {
    recordCalls = 0;
    const fallback = await (await handler(request({codes, qualificationId: '118741'}))).json();
    assert.equal(fallback.qualification?.saqaId, '118741', mode + ' preserves verified parent');
    assert.equal(fallback.sourceUrl, mode === 'retry' ? sourceUrl : mirrorUrl, 'Actual official source retained');
  }
  mode = 'unsafe-redirect';
  assert.ok((await (await handler(request())).json()).error, 'External redirects rejected');
  mode = 'unavailable';
  assert.match((await (await handler(request())).json()).error, /could not be reached/);
  mode = 'valid';
  const expanded = await (await handler(request({ codes: [codes[0]], qualificationId: '118741', includeKinds: ['PM', 'WM'] }))).json();
  assert.deepEqual(expanded.units.map((unit: any) => unit.us), [codes[0], codes[3], codes[4]], 'Empty headings load their respective official module lists');
  const headingOnly = await (await handler(request({ codes: [], qualificationId: '118741', includeKinds: ['PM', 'WM'] }))).json();
  assert.deepEqual(headingOnly.units.map((unit: any) => unit.us), [codes[3], codes[4]], 'A known qualification can populate headings without existing learning codes');

  for (mode of ['unsafe', 'wrong-record', 'wrong-id']) assert.ok((await (await handler(request())).json()).error, mode);
  mode = 'valid';
  const next: QualificationDraft = { qualification: { title: 'Pack', saqaId: '', nqfLevel: 0, credits: -1, description: '' }, modules: [{ name: 'Knowledge modules', description: 'Module group', outcomes: ['Apply consulting knowledge'], units: codes.map(us => ({ us, title: us, nqf: 0, credits: -1, description: '', outcomes: [] })) }], issues: ['Occupational module codes cannot be looked up as SAQA unit standards.'] };
  let batchCalls = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/occupational-metadata'); batchCalls++;
    assert.deepEqual(JSON.parse(String(init?.body)).codes, codes);
    return Response.json(result);
  };
  const completed = await completeQualificationMetadata(next, 'token', 'gpt-4.1-mini', () => {}, () => {}, true, true);
  assert.equal(completed.qualification.saqaId, '118741', 'Discover the qualification ID from module codes');
  assert.equal(completed.modules[0].units[0].nqf, 5);
  assert.equal(completed.modules[0].units[0].outcomes.length, 1);
  assert.equal(completed.sources?.[0].url, sourceUrl);
  assert.ok(completed.issues.some(issue => issue.includes('printed code discrepancies')));
  assert.ok(!completed.issues.some(issue => issue.includes('cannot be looked up')));
  const course = createCourse(packCourseDetails(completed), completed.modules);
  assert.equal(course.modules[0].units[0].metadataSource, sourceUrl, 'Keep the qualification provenance instead of a numeric unit URL');
  await completeQualificationMetadata(completed, 'token', 'gpt-4.1-mini', () => {}, () => {});
  assert.equal(batchCalls, 1, 'A completed review saves without rerunning SAQA research');
  assert.equal(next.qualification.saqaId, '', 'Input draft is unchanged');
  console.log('PASS: SAQA discovery, restricted source fetch, real module rows, printed-code variations, parent metadata, suggested outcomes, automatic completion and save.');
} finally { globalThis.fetch = originalFetch; }

// Optional integration check reads the public SAQA page without paid AI calls.
if (process.argv.includes('--live-source')) {
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(20000), redirect: 'error' });
  assert.equal(response.status, 200);
  const codes = Array.from({ length: 20 }, (_, index) => `242101-000-00-KM-${String(index + 1).padStart(2, '0')}`);
  const rows = readOccupationalModuleRows(saqaRecordText(await response.text()), codes, ['PM', 'WM']);
  assert.equal(rows.filter(row => row.us.includes('-KM-')).length, 20);
  assert.equal(rows.filter(row => row.us.includes('-PM-')).length, 7);
  assert.equal(rows.filter(row => row.us.includes('-WM-')).length, 7);
  console.log(`PASS: live SAQA record — 20 KM, 7 PM and 7 WM module rows, ${rows.reduce((sum, row) => sum + row.credits, 0)} total credits.`);
}
