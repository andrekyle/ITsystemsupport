import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRegionalMapGroup, regionalMapOperations, regionalFolderLocation } from '../src/lib/regionalMap';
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

test('new locations appear on their group map with saved coordinates and learner counts', () => {
  const mapped = [
    { id: 'custom-group', parent: '', name: 'Custom group', path: 'Custom group' },
    { id: 'new-town', parent: 'custom-group', name: 'New Town', path: 'Custom group/New Town', latitude: -26.1, longitude: 28.2, province: 'Gauteng' },
    { id: 'new-learner', parent: 'new-town', name: 'New Learner', path: 'Custom group/New Town/New Learner' },
  ];
  assert.equal(isRegionalMapGroup(mapped[0], mapped), true);
  const places = regionalMapOperations([], 'New Learner', mapped, 'custom-group');
  assert.equal(places.length, 1); assert.equal(places[0].lat, -26.1); assert.equal(places[0].lng, 28.2);
  assert.equal(places[0].learners, 1); assert.equal(places[0].province, 'Gauteng');
  assert.equal(regionalMapOperations([], '', mapped, 'uploaded-group').length, 0);
  assert.equal(regionalFolderLocation({ ...mapped[1], latitude: 999 }), undefined);
});
