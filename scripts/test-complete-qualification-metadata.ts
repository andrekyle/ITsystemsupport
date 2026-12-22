import assert from 'node:assert/strict';
import { completeQualificationMetadata } from '../src/lib/completeQualificationMetadata';
import type { QualificationDraft } from '../src/lib/qualificationPack';
import { validateCourseDetails, validateCourseModules } from '../src/lib/courseMetadata';
import { packCourseDetails } from '../src/lib/qualificationPack';
import { saqaUnitStandardId } from '../src/lib/saqaCodes';
const draft: QualificationDraft = { qualification: { title: 'Management', saqaId: '59201', nqfLevel: 0, credits: -1, description: 'Management skills' }, modules: [{ name: 'Team development', description: 'Team skills', outcomes: ['Lead teams'], units: [{ us: '252034', title: 'Unit Standard 252034', nqf: 0, credits: -1, description: 'Manage teams', outcomes: ['Develop teams'] }] }], issues: [] };
const original = globalThis.fetch;
let current = draft;
const requests: string[] = [];
let fail: 'json' | 'plain-text' | false = 'json';
globalThis.fetch = async (_input, init) => {
  const body = JSON.parse(String(init?.body)); requests.push(body.us);
  if (body.kind === 'qualification') return Response.json({ metadata: { us: '59201', title: 'Generic Management', nqf: 5, credits: 162 } });
  if (fail === 'json') return Response.json({ error: 'SAQA unavailable' }, { status: 502 });
  if (fail === 'plain-text') return new Response('An error occurred while reading SAQA.', { status: 502, headers: { 'Content-Type': 'text/plain' } });
  return Response.json({ metadata: { us: '252034', title: 'Monitor and evaluate team members', nqf: 5, credits: 8 } });
};
try {
  await assert.rejects(completeQualificationMetadata(draft, 'token', 'gpt-4.1-mini', value => { current = value; }, () => {}), /252034: SAQA unavailable/);
  assert.equal(current.qualification.credits, 162, 'Completed lookups survive failure');
  fail = 'plain-text';
  await assert.rejects(
    completeQualificationMetadata(current, 'token', 'gpt-4.1-mini', () => {}, () => {}),
    /SAQA unit standard 252034 lookup failed: \/api\/unit-metadata returned HTTP 502 with text\/plain, not JSON\. Server response: "An error occurred while reading SAQA\."/,
  );
  fail = false;
  const progress: number[] = [];
  current = await completeQualificationMetadata(current, 'token', 'gpt-4.1-mini', value => { current = value; }, (_message, done, total) => { progress.push(done / total); });
  assert.deepEqual(requests, ['59201', '252034', '252034', '252034'], 'Retry skips completed records');
  assert.equal(current.modules[0].units[0].nqf, 5);
  assert.equal(current.modules[0].units[0].credits, 8);
  assert.equal(progress.at(-1), 1);
  await completeQualificationMetadata(current, 'token', 'gpt-4.1-mini', () => {}, () => {});
  assert.equal(requests.length, 4, 'Complete metadata needs no lookup on save');
  const invalid = structuredClone(current);
  invalid.modules[0].units[0].us = '252034: invalid code';
  invalid.modules[0].units[0].title = 'Unit Standard 252034';
  await assert.rejects(
    completeQualificationMetadata(invalid, 'token', 'gpt-4.1-mini', () => {}, () => {}),
    /SAQA unit standard 252034: invalid code lookup was not sent: the SAQA code must be a non-zero number with at most 9 digits/,
  );
  assert.equal(requests.length, 4, 'Invalid codes are rejected before making a request');
  const legacy = structuredClone(current);
  legacy.modules[0].units = [
    { ...legacy.modules[0].units[0], us: '8968.1', title: 'Communication section one', nqf: 0, credits: -1 },
    { ...legacy.modules[0].units[0], us: '8968.2', title: 'Communication section two', nqf: 3, credits: 2 },
  ];
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.us, '8968', 'Legacy sections look up their parent SAQA record');
    assert.equal(body.kind, 'unit');
    return Response.json({ metadata: { us: '8968', title: 'Official parent standard', nqf: 3, credits: 5 } });
  };
  const completedLegacy = await completeQualificationMetadata(legacy, 'token', 'gpt-4.1-mini', () => {}, () => {}, true);
  assert.deepEqual(completedLegacy.modules[0].units.map(unit => unit.us), ['8968.1', '8968.2']);
  assert.equal(completedLegacy.modules[0].units[0].title, 'Communication section one');
  assert.equal(completedLegacy.modules[0].units[0].nqf, 3);
  assert.equal(completedLegacy.modules[0].units[1].credits, 2, 'Keep allocated section credits on refresh');
  assert.equal(completedLegacy.issues.length, 2, 'Explain parent registration and credit allocation');
  const details = packCourseDetails(completedLegacy);
  validateCourseDetails(details);
  validateCourseModules(completedLegacy.modules, details.unitCounts, details);
  assert.throws(() => validateCourseDetails({ ...details, unitCodes: [['8968.1', '8968.1']] }), /more than once/);
  for (const code of ['0', '8968.', '8968.bad', '8968.1/other', '1234567890', '8968: invalid']) assert.equal(saqaUnitStandardId(code), null);
  const invalidQualification = structuredClone(completedLegacy);
  const missingQualification = structuredClone(completedLegacy);
  missingQualification.qualification.saqaId = '';
  missingQualification.qualification.nqfLevel = 0;
  missingQualification.qualification.credits = -1;
  let blankLookupCalls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { blankLookupCalls++; throw new Error('Unexpected lookup'); };
  const review = await completeQualificationMetadata(missingQualification, 'token', 'gpt-4.1-mini', () => {}, () => {}, false, true);
  assert.equal(blankLookupCalls, 0, 'Missing qualification IDs are never sent for lookup');
  assert.equal(review.qualification.saqaId, '', 'Do not invent qualification registration IDs');
  assert.equal(review.qualification.nqfLevel, 0, 'Leave unknown registration metadata for review');
  assert.ok(review.issues.some(issue => issue.includes('Folder tiles do not need codes')));
  await assert.rejects(completeQualificationMetadata(missingQualification, 'token', 'gpt-4.1-mini', () => {}, () => {}), /lookup was not sent/);
  assert.equal(blankLookupCalls, 0, 'Save still rejects a missing ID without calling the server');
  globalThis.fetch = previousFetch;
  invalidQualification.qualification.saqaId = '59201.1';
  invalidQualification.qualification.nqfLevel = 0;
  await assert.rejects(completeQualificationMetadata(invalidQualification, 'token', 'gpt-4.1-mini', () => {}, () => {}), /lookup was not sent/);
  assert.deepEqual(legacy.modules[0].units.map(unit => unit.credits), [-1, 2], 'Do not mutate the input draft');
  const underscore = structuredClone(legacy);
  underscore.modules[0].units.forEach(unit => { unit.us = unit.us.replace('.', '_'); });
  const completedUnderscore = await completeQualificationMetadata(underscore, 'token', 'gpt-4.1-mini', () => {}, () => {}, true);
  assert.deepEqual(completedUnderscore.modules[0].units.map(unit => unit.us), ['8968_1', '8968_2'], 'Preserve underscore references');
  assert.equal(completedUnderscore.modules[0].units[0].title, 'Communication section one');
  assert.equal(completedUnderscore.modules[0].units[1].credits, 2);
  const underscoreDetails = packCourseDetails(completedUnderscore);
  validateCourseDetails(underscoreDetails);
  validateCourseModules(completedUnderscore.modules, underscoreDetails.unitCounts, underscoreDetails);
  const placeholderSection = structuredClone(completedUnderscore);
  placeholderSection.modules[0].units[0].title = 'Unit Standard 8968_1';
  const filled = await completeQualificationMetadata(placeholderSection, 'token', 'gpt-4.1-mini', () => {}, () => {});
  assert.equal(filled.modules[0].units[0].title, 'Official parent standard', 'Recognise underscore placeholder titles on save');
  for (const code of ['8968_', '8968__1', '8968_bad', '8968_1/other', '0_1']) assert.equal(saqaUnitStandardId(code), null);
  console.log('PASS: metadata progress, partial failure, plain-text error, resumable lookup and invalid SAQA codes.');
} finally { globalThis.fetch = original; }
