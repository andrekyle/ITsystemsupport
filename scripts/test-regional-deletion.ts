import assert from 'node:assert/strict';
import { regionalDeletionTargets, selectedRegionalDeletionTargets } from '../src/lib/regionalDeletionTargets';
import type { ClientDocument } from '../src/lib/clientPortal';

const folders = [
  { id: 'child', parent: 'root', name: 'Child', path: 'Root/Child' },
  { id: 'root', parent: '', name: 'Root', path: 'Root' },
  { id: 'grandchild', parent: 'child', name: 'Nested', path: 'Root/Child/Nested' },
  { id: 'root-other', parent: '', name: 'Other', path: 'Other' },
];
const documents = ['root/a.pdf', 'child/checklist-1/b.pdf', 'grandchild/c.pdf', 'root-other/d.pdf', 'rootish/e.pdf'].map((path, index) => ({ id: String(index), storage_path: `mpact/regional/${path}` } as ClientDocument));
assert.deepEqual(regionalDeletionTargets('root', folders, documents).files.map(doc => doc.id), ['0', '1', '2']);
assert.equal(regionalDeletionTargets('root', folders, documents).folders.length, 3);
assert.deepEqual(regionalDeletionTargets('missing', folders, documents), { folders: [], files: [] });
assert.deepEqual(regionalDeletionTargets('', folders, documents), { folders: [], files: [] });
const cyclic = [...folders, { id: 'cycle', parent: 'cycle', name: 'Cycle', path: 'Cycle' }];
assert.equal(regionalDeletionTargets('cycle', cyclic, documents).folders.length, 1);
console.log('Regional deletion scope checks passed.');
const mixed = selectedRegionalDeletionTargets(['folder:child', 'folder:grandchild', 'file:1', 'file:3'], folders, documents);
assert.deepEqual(mixed.folders.map(folder => folder.id), ['child', 'grandchild']);
assert.deepEqual(mixed.files.map(doc => doc.id), ['1', '2', '3']);
assert.deepEqual(selectedRegionalDeletionTargets(['file:0'], folders, documents).files.map(doc => doc.id), ['0']);
assert.equal(selectedRegionalDeletionTargets(['file:0'], folders, documents).folders.length, 0);
assert.deepEqual(selectedRegionalDeletionTargets(['folder:missing', 'file:missing'], folders, documents), {folders: [], files: []});
console.log('Selected deletion scope and deduplication checks passed.');
