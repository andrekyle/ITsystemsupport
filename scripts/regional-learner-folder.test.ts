import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRegionalLearnerFolder, resolveRegionalLearnerFolder } from '../src/lib/regionalLearnerFolder';
import { planRegionalFolderUpload } from '../src/lib/regionalFolderUpload';
import type { RegionalFolder } from '../src/lib/mpactRegionalFolders';

test('imported learner document folders show the same checklist as original learner folders', () => {
  const parent = { id: 'parent', parent: 'cohort', name: 'Lucky Nkuna', path: 'Cohort/Lucky Nkuna' };
  const imported: RegionalFolder = { id: 'imported', parent: 'parent', name: 'Lucky Nkuna', path: 'Cohort/Lucky Nkuna/Lucky Nkuna', kind: 'folder' };
  assert.equal(isRegionalLearnerFolder(imported, [parent, imported]), true);
  assert.equal(isRegionalLearnerFolder(parent, [parent, imported]), false);
  assert.equal(isRegionalLearnerFolder(parent, [parent]), true);
});

test('regions, registers and containers stay outside learner checklist handling', () => {
  assert.equal(isRegionalLearnerFolder(undefined, []), false);
  assert.equal(isRegionalLearnerFolder({ id: 'r', parent: '', name: 'Atlantis', path: 'Atlantis', kind: 'region' }, []), false);
  assert.equal(isRegionalLearnerFolder({ id: 'r', parent: '', name: 'Attendance Registers', path: 'Registers', kind: 'folder' }, []), false);
  const group = { id: 'group', parent: '', name: 'Trainees Data', path: 'Trainees Data', kind: 'folder' as const };
  assert.equal(isRegionalLearnerFolder(group, [group, { id: 'child', parent: group.id, name: 'Learner', path: 'Trainees Data/Learner' }]), false);
});

test('subsequent uploads into an imported learner folder are routed there without another nested folder', () => {
  const folder: RegionalFolder = { id: 'learner', parent: 'cohort', name: 'Lucky Nkuna', path: 'Cohort/Lucky Nkuna', kind: 'folder' };
  const folders = [folder];
  const file = { name: 'Registration.pdf', size: 10 } as File;
  const plan = planRegionalFolderUpload([{ file, relativePath: 'Lucky Nkuna/Registration.pdf' }], folder.id, folders,
    isRegionalLearnerFolder(folder, folders) ? folder : undefined);
  assert.equal(plan.folders.length, 0);
  assert.equal(plan.uploads[0].folder.id, folder.id);
});

test('a learner click skips repeated import folders and opens the checklist directly', () => {
  const folders: RegionalFolder[] = [
    { id: 'learner', parent: 'cohort', name: 'Lucky Nkuna', path: 'Cohort/Lucky Nkuna' },
    { id: 'wrapper', parent: 'learner', name: 'Lucky Nkuna', path: 'Cohort/Lucky Nkuna/Lucky Nkuna', kind: 'folder' },
    { id: 'documents', parent: 'wrapper', name: 'lucky_nkuna', path: 'Cohort/Lucky Nkuna/Lucky Nkuna/lucky_nkuna', kind: 'folder' },
  ];
  assert.equal(resolveRegionalLearnerFolder('learner', folders)?.id, 'documents');
  assert.equal(resolveRegionalLearnerFolder('documents', folders)?.id, 'documents');
  assert.equal(resolveRegionalLearnerFolder('missing', folders), undefined);
  assert.equal(resolveRegionalLearnerFolder('learner', folders, [{ storage_path: 'mpact/regional/other/checklist-2/id/file.pdf' }])?.id, 'documents');
});

test('does not skip ordinary group levels or hide documents stored in a wrapper', () => {
  const folders: RegionalFolder[] = [
    { id: 'region', parent: '', name: 'Atlantis', path: 'Atlantis', kind: 'region' },
    { id: 'group', parent: 'region', name: 'Trainees Data', path: 'Atlantis/Trainees Data', kind: 'folder' },
    { id: 'learner', parent: 'group', name: 'Lucky Nkuna', path: 'Atlantis/Trainees Data/Lucky Nkuna' },
    { id: 'documents', parent: 'learner', name: 'Lucky Nkuna', path: 'Atlantis/Trainees Data/Lucky Nkuna/Lucky Nkuna', kind: 'folder' },
  ];
  assert.equal(resolveRegionalLearnerFolder('region', folders), undefined);
  assert.equal(resolveRegionalLearnerFolder('group', folders), undefined);
  assert.equal(resolveRegionalLearnerFolder('learner', folders, [{ storage_path: 'mpact/regional/learner/id/file.pdf' }]), undefined);
  assert.equal(resolveRegionalLearnerFolder('learner', [...folders, { id: 'other', parent: 'learner', name: 'Other', path: 'Other' }]), undefined);
});

test('stops safely if imported folder data contains a cycle', () => {
  const folders: RegionalFolder[] = [
    { id: 'a', parent: 'b', name: 'Learner', path: 'Learner', kind: 'folder' },
    { id: 'b', parent: 'a', name: 'Learner', path: 'Learner/Learner', kind: 'folder' },
  ];
  assert.equal(resolveRegionalLearnerFolder('a', folders), undefined);
});
