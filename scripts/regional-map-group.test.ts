import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRegionalMapGroup, regionalMapOperations } from '../src/lib/regionalMap';
import type { ClientDocument } from '../src/lib/clientPortal';

const folders = [
  {id:'uploaded-group', parent:'', name:'Employed Learners_Mpact Operations', path:'Uploaded'},
  {id:'uploaded-atlantis', parent:'uploaded-group', name:'Atlantis', path:'Uploaded/Atlantis'},
  {id:'learner', parent:'uploaded-atlantis', name:'Learner One', path:'Uploaded/Atlantis/Learner One'},
  {id:'other-group', parent:'', name:'Another group', path:'Other'},
  {id:'other-atlantis', parent:'other-group', name:'Atlantis', path:'Other/Atlantis'},
];
test('uploaded groups retain their map without the original seed ID', () => {
  assert.equal(isRegionalMapGroup(folders[0], folders), true);
  const documents = [{ storage_path:'mpact/regional/learner/checklist-1/id.pdf' }] as ClientDocument[];
  const operations = regionalMapOperations(documents, '', folders, 'uploaded-group');
  assert.equal(operations.length, 1);
  assert.equal(operations[0].id, 'uploaded-atlantis');
  assert.equal(operations[0].learners, 1);
  assert.equal(operations[0].documents, 1);
  assert.equal(operations[0].province, 'Western Cape');
});
test('known operation children enable a map and results stay scoped to the selected group', () => {
  assert.equal(isRegionalMapGroup(folders[3], folders), true);
  assert.equal(regionalMapOperations([], '', folders, 'other-group')[0].id, 'other-atlantis');
  assert.equal(regionalMapOperations([], 'unknown location', folders, 'uploaded-group').length, 0);
  assert.equal(isRegionalMapGroup(folders[2], folders), false);
});
