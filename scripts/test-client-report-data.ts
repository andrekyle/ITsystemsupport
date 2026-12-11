import assert from 'node:assert/strict';
import { buildClientReportData } from '../src/lib/clientReportData';
import type { ClientDashboardData, ClientLearner } from '../src/lib/clientPortal';

const published: ClientLearner = { learner_ref: 'published', name: 'Published Mpact Learner', programme: 'Mpact Programme', status: 'Enrolled', start_date: null, end_date: null };
const dashboard: ClientDashboardData = {
  learners: [
    { learner_ref: 'foreign', name: 'Foreign Learner', progress: { units: {} } },
    { learner_ref: 'published', name: 'Stale name', progress: { units: { '123': { activities: { training: true }, quiz: { attempts: 2 }, logbook: { answer: 'Private answer text' } } } } },
  ],
  attendance: [{ date: '2026-12-11', signer_count: 2, rows: { foreign: { name: 'Foreign Learner' }, published: { name: 'Published Mpact Learner' } } }],
};
const empty = buildClientReportData('Mpact', [], dashboard);
assert.equal(empty.totalLearners, 0);
assert.deepEqual(empty.learners, []);
assert.deepEqual(empty.attendance, []);
assert(!JSON.stringify(empty).includes('Foreign Learner'));
const data = buildClientReportData('Mpact', [published], dashboard);
assert.equal(data.totalLearners, 1);
assert.equal(data.learners[0].name, published.name);
assert.equal(data.learners[0].unitProgress?.[0].quizAttempts, 2);
assert.deepEqual(data.attendance[0].signedLearners, [published.name]);
for (const excluded of ['Foreign Learner', 'Stale name', 'Private answer text']) assert(!JSON.stringify(data).includes(excluded), excluded);
assert.equal(buildClientReportData('Mpact', [published], null).learners[0].unitProgress, null);
console.log('PASS: client reports use only published learners, filter unrelated dashboard rows, preserve unknown results and omit private answer text.');
