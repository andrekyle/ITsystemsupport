import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { planRegionalFolderUpload } from '../src/lib/regionalFolderUpload';
import { MPACT_REGIONAL_FOLDERS } from '../src/lib/mpactRegionalFolders';

function file(path: string, size = 10) {
  return { name: path.split('/').pop()!, webkitRelativePath: path, size } as File;
}
test('folder import preserves hierarchy, reuses existing siblings, and rejects invalid selections before upload', () => {
  const parent = MPACT_REGIONAL_FOLDERS[0];
  const plan = planRegionalFolderUpload([file('Atlantis/Report.pdf'), file('Atlantis/New/A.pdf'), file('Atlantis/New/B.pdf')], parent.id, MPACT_REGIONAL_FOLDERS);
  assert.equal(plan.folders.length, 1);
  assert.equal(plan.folders[0].name, 'New');
  assert.equal(plan.uploads[0].folder.name, 'Atlantis');
  assert.equal(plan.uploads[1].folder.id, plan.uploads[2].folder.id);
  assert.equal(new Set(plan.uploads.map(item => item.id)).size, 3);
  assert.throws(() => planRegionalFolderUpload([file('Bad/../x')], '', []));
  assert.throws(() => planRegionalFolderUpload([file('Loose.pdf')], '', []));
  assert.throws(() => planRegionalFolderUpload([file('Folder/Big.pdf', 51 * 1024 * 1024)], '', []));
  assert.throws(() => planRegionalFolderUpload([], '', []));
  const dropped = planRegionalFolderUpload([{ file: file('unused.pdf'), relativePath: 'Dropped folder/Nested/File.pdf' }], '', []);
  assert.equal(dropped.uploads[0].folder.path, 'Dropped folder/Nested', 'Dropped folders use explicit relative paths without a native directory input');
});

test('migration preserves existing IDs and enforces folder read/write permissions and sibling uniqueness', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated;
      create function public.can_manage_mpact_documents() returns boolean language sql as $$ select current_setting('test.manage', true) = 'yes' $$;
      create function public.client_portal_access(text) returns boolean language sql as $$ select current_setting('test.access', true) = 'yes' $$;
      create function public.can_preview_client_portal(text) returns boolean language sql as $$ select false $$;`);
    await db.exec(readFileSync('supabase/migrations/20261221_mpact_regional_folders.sql', 'utf8'));
    const result = await db.query<{ id: string }>('select id from mpact_regional_folders');
    assert.deepEqual(result.rows.map(row => row.id).sort(), MPACT_REGIONAL_FOLDERS.map(row => row.id).sort());
    await db.exec(`set role authenticated; set test.manage = 'no'; set test.access = 'yes'`);
    assert.equal((await db.query('select * from mpact_regional_folders')).rows.length, result.rows.length);
    await assert.rejects(db.exec(`insert into mpact_regional_folders values ('forbidden','','Forbidden','Forbidden','region')`), /row-level security/);
    await db.exec(`set test.access = 'no'`);
    assert.equal((await db.query('select * from mpact_regional_folders')).rows.length, 0);
    await db.exec(`set test.manage = 'yes'; insert into mpact_regional_folders (id,parent,name,path,kind) values ('region','','New Region','New Region','region')`);
    await assert.rejects(db.exec(`insert into mpact_regional_folders (id,parent,name,path,kind) values ('duplicate','','new region','new region','region')`), /unique/);
    await assert.rejects(db.exec(`insert into mpact_regional_folders (id,parent,name,path,kind) values ('invalid','','../bad','bad','folder')`), /check constraint/);
  } finally { await db.close(); }
});

test('root imports recognise operation names inside wrappers and decorated folder names', () => {
  const plan = planRegionalFolderUpload([
    file('December export/MPACT - EAST_LONDON/Learner One/ID.pdf'),
    file('December export/Atlantis/Learner Two/CV.pdf'),
  ], '', MPACT_REGIONAL_FOLDERS);
  const eastLondon = MPACT_REGIONAL_FOLDERS.find(folder => folder.name === 'East London')!;
  const atlantis = MPACT_REGIONAL_FOLDERS.find(folder => folder.name === 'Atlantis')!;
  assert.equal(plan.uploads[0].folder.parent, eastLondon.id);
  assert.equal(plan.uploads[1].folder.parent, atlantis.id);
  assert.equal(plan.folders.some(folder => folder.name === 'December export'), false);
});

test('unknown and ambiguous names retain their folders; explicit destinations stay authoritative', () => {
  const ambiguous = planRegionalFolderUpload([file('Atlantis and Brakpan/Learner/ID.pdf')], '', MPACT_REGIONAL_FOLDERS);
  assert.equal(ambiguous.folders[0].parent, '');
  assert.equal(ambiguous.folders[0].name, 'Atlantis and Brakpan');
  const unknown = planRegionalFolderUpload([file('New location/Learner/ID.pdf')], '', []);
  assert.equal(unknown.folders[0].name, 'New location');
  const explicit = MPACT_REGIONAL_FOLDERS.find(folder => folder.name === 'Brakpan')!;
  const nested = planRegionalFolderUpload([file('Atlantis/Learner/ID.pdf')], explicit.id, MPACT_REGIONAL_FOLDERS);
  assert.equal(nested.folders[0].parent, explicit.id);
  assert.throws(() => planRegionalFolderUpload([file('Pack/ID.pdf')], 'deleted-parent', []), /no longer exists/);
});

test('recognised root import recreates only the required group and operation after deletion', () => {
  const plan = planRegionalFolderUpload([file('Atlantis/Learner/ID.pdf')], '', []);
  assert.equal(plan.folders[0].name, 'Employed learners');
  assert.equal(plan.folders[0].parent, '');
  assert.equal(plan.folders[1].name, 'Atlantis');
  assert.equal(plan.folders[1].parent, plan.folders[0].id);
  assert.equal(plan.uploads[0].folder.parent, plan.folders[1].id);
});
