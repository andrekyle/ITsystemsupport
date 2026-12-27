import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchInductionDocument, inductionDocumentIndex, inductionDocumentPath } from '../src/lib/inductionDocumentMatch';
import { planRegionalFolderUpload } from '../src/lib/regionalFolderUpload';

test('identifies document headings despite generic filenames', () => {
  assert.equal(matchInductionDocument('scan001.pdf', 'INFORMATION SHARING CONSENT'), 0);
  assert.equal(matchInductionDocument('scan002.pdf', 'ANTI-BRIBERY LETTER'), 1);
  assert.equal(matchInductionDocument('scan003.pdf', 'Learner Registration Form'), 2);
  assert.equal(matchInductionDocument('scan004.pdf', 'Affidavit'), 3);
  assert.equal(matchInductionDocument('scan005.pdf', 'Fixed-term employment contract'), 4);
  assert.equal(matchInductionDocument('scan006.pdf', 'EEA1 Employment Equity Declaration'), 5);
  assert.equal(matchInductionDocument('scan007.pdf', 'Code of Ethics'), 6);
  assert.equal(matchInductionDocument('scan008.pdf', 'Confirmation of banking details'), 7);
  assert.equal(matchInductionDocument('scan009.pdf', 'Curriculum Vitae'), 8);
  assert.equal(matchInductionDocument('scan010.pdf', 'National Senior Certificate'), 9);
  assert.equal(matchInductionDocument('scan011.pdf', 'Identity Document'), 10);
  assert.equal(matchInductionDocument('scan012.pdf', 'South African Revenue Service'), 11);
  assert.equal(matchInductionDocument('scan013.pdf', 'Proof of disability'), 12);
});

test('content overrides filenames; unrelated and ambiguous documents remain unassigned', () => {
  assert.equal(matchInductionDocument('CV.pdf', 'AFFIDAVIT'), 3);
  assert.equal(matchInductionDocument('budget.pdf', 'Office budget and bank reconciliation'), -1);
  assert.equal(matchInductionDocument('pack.pdf', 'AFFIDAVIT\nCODE OF ETHICS'), -1);
  assert.equal(matchInductionDocument('Bank_Confirmation_Letter.pdf'), 7);
  assert.equal(matchInductionDocument('meeting-minutes.pdf'), -1);
});

test('assignments preserve learner boundaries and support unassignment', () => {
  const prefix = 'mpact/regional/learner-a/';
  const path = inductionDocumentPath(prefix, 7, 'file-id', 'Bank letter.pdf');
  assert.equal(path, `${prefix}checklist-7/file-id/Bank_letter.pdf`);
  assert.equal(inductionDocumentIndex(path, prefix), 7);
  assert.equal(inductionDocumentIndex(path, 'mpact/regional/learner-b/'), -1);
  assert.equal(inductionDocumentIndex(`${prefix}checklist-99/id/x.pdf`, prefix), -1);
  assert.equal(inductionDocumentIndex(inductionDocumentPath(prefix, -1, 'id', 'x.pdf'), prefix), -1);
  assert.throws(() => inductionDocumentPath(prefix, 99, 'id', 'x.pdf'));
});

test('uploading inside a learner flattens folder contents into that learner without creating extra folders', () => {
  const learner = { id: 'learner-a', parent: 'cohort', name: 'Learner A', path: 'Cohort/Learner A' };
  const file = { name: 'Scan.pdf', size: 10 } as File;
  const plan = planRegionalFolderUpload([{ file, relativePath: 'Pack/Nested/Scan.pdf' }], learner.id, [learner], learner);
  assert.equal(plan.folders.length, 0);
  assert.equal(plan.uploads.length, 1);
  assert.equal(plan.uploads[0].folder.id, learner.id);
  assert.equal(plan.uploads[0].file, file);
});
