import assert from 'node:assert/strict';
import { regionalMoveSelection, regionalMoveFilePath } from '../src/lib/regionalMove';
import type { ClientDocument } from '../src/lib/clientPortal';

const folders = [
  { id: 'region', parent: '', name: 'Region', path: 'Region' },
  { id: 'learner', parent: 'region', name: 'Learner', path: 'Region/Learner' },
  { id: 'nested', parent: 'learner', name: 'Nested', path: 'Region/Learner/Nested' },
  { id: 'other', parent: '', name: 'Other', path: 'Other' },
];
const docs = [
  { id: 'inside', storage_path: 'mpact/regional/nested/checklist-1/x/a.pdf' },
  { id: 'outside', storage_path: 'mpact/regional/other/x/b.pdf' },
] as ClientDocument[];
const selected = regionalMoveSelection(['folder:learner', 'folder:nested', 'file:inside', 'file:outside'], folders, docs);
assert.deepEqual(selected.folders.map(entry => entry.id), ['learner']);
assert.deepEqual(selected.files.map(entry => entry.id), ['outside']);
assert.deepEqual([...selected.excluded], ['learner', 'nested']);
assert.equal(regionalMoveFilePath(docs[0].storage_path, 'other', 'unique'), 'mpact/regional/other/checklist-1/unique/a.pdf');
assert.equal(regionalMoveFilePath(docs[1].storage_path, 'learner', 'unique'), 'mpact/regional/learner/unique/b.pdf');
assert.throws(() => regionalMoveFilePath('other/file.pdf', 'learner', 'unique'));
console.log('PASS: nested selections, carried files, destination exclusions, and checklist paths.');
