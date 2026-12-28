import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema storage;
  grant usage on schema storage to authenticated;
  create table storage.objects(bucket_id text, name text);
  create function public.can_manage_mpact_documents() returns boolean language sql as $$
    select current_setting('test.can_manage', true) = 'true'
  $$;
  create table public.mpact_regional_folders(id text primary key, parent text not null, name text not null, path text not null, kind text);
  create unique index sibling on public.mpact_regional_folders(parent, lower(name));
  create table public.client_portal_documents(id uuid primary key, tenant_id text, storage_path text unique, title text, filename text default 'a.pdf');
  grant select, insert, update on public.mpact_regional_folders, public.client_portal_documents, storage.objects to authenticated;
  insert into public.mpact_regional_folders values
    ('a','','A','A','region'), ('b','','B','B','region'),
    ('learner','a','Learner','A/Learner','folder'), ('nested','learner','Nested','A/Learner/Nested','folder'),
    ('collision','b','Duplicate','B/Duplicate','folder'), ('duplicate','a','Duplicate','A/Duplicate','folder');
  insert into public.client_portal_documents(id,tenant_id,storage_path) values
    ('00000000-0000-0000-0000-000000000001','mpact','mpact/regional/nested/checklist-1/one/a.pdf'),
    ('00000000-0000-0000-0000-000000000002','other','other/private.pdf');
  set test.can_manage = 'true';
`);
await db.exec(readFileSync('supabase/migrations/20261228_mpact_regional_move.sql', 'utf8'));
await db.exec('set role authenticated');
const move = (destination, folders = [], files = []) => db.query('select public.move_mpact_regional_items($1, $2, $3::jsonb)', [destination, folders, JSON.stringify(files)]);
await assert.rejects(move('nested', ['learner']), /itself or its contents/);
await assert.rejects(move('b', ['duplicate']), /already exists/);
await assert.rejects(move('b', ['missing']), /no longer exists/);
await assert.rejects(move('b', ['learner', 'nested']), /parent folder only/);
await db.exec("set test.can_manage = 'false'");
await assert.rejects(move('b', ['learner']), /permission/);
await db.exec("set test.can_manage = 'true'");
await move('b', ['learner']);
let result = await db.query("select id, parent, path from public.mpact_regional_folders where id in ('learner','nested') order by id");
assert.deepEqual(result.rows, [
  { id: 'learner', parent: 'b', path: 'B/Learner' },
  { id: 'nested', parent: 'learner', path: 'B/Learner/Nested' },
]);
assert.equal((await db.query('select storage_path from public.client_portal_documents order by id')).rows[0].storage_path, 'mpact/regional/nested/checklist-1/one/a.pdf');
const file = { id: '00000000-0000-0000-0000-000000000001', from_path: 'mpact/regional/nested/checklist-1/one/a.pdf', to_path: 'mpact/regional/a/checklist-1/new/a.pdf' };
// Failure after folder changes must roll back the entire transaction.
await assert.rejects(move('a', ['learner'], [file]), /copy is missing/);
assert.equal((await db.query("select parent from public.mpact_regional_folders where id='learner'")).rows[0].parent, 'b');
await db.query('insert into storage.objects values ($1,$2)', ['client-evidence', file.to_path]);
await assert.rejects(move('b', [], [file]), /Invalid regional document path/);
await assert.rejects(move('a', [], [{ ...file, id: '00000000-0000-0000-0000-000000000002' }]), /document changed/);
await move('a', ['learner'], [file]);
assert.equal((await db.query('select storage_path from public.client_portal_documents order by id')).rows[0].storage_path, file.to_path);
assert.equal((await db.query('select title from public.client_portal_documents order by id')).rows[0].title, 'A - a.pdf');
await assert.rejects(move('a', [], [file]), /document changed/);
await db.close();
console.log('PASS: authorized folder/file moves, descendant paths, stable storage, cycles, collisions, missing copies, tenant scope, stale documents, and transaction rollback.');
