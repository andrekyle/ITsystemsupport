import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const owner = '00000000-0000-0000-0000-000000000001';
const other = '00000000-0000-0000-0000-000000000002';
try {
  await db.exec(`
    create role authenticated;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
    create function public.can_manage_qualifications() returns boolean language sql stable as $$ select current_setting('test.manage')::boolean $$;
    create function public.is_admin() returns boolean language sql stable as $$ select current_setting('test.super')::boolean $$;
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to authenticated;
    grant select, insert, delete on storage.objects to authenticated;
  `);
  const migration = readFileSync('supabase/migrations/20261210_qualification_page_storage.sql', 'utf8');
  await db.exec(migration);
  await db.exec(migration); // Safe to rerun, including when the bucket already exists.
  assert.equal((await db.query("select public from storage.buckets where id='form-pages'")).rows[0].public, true);
  await db.query('insert into storage.objects values ($1,$2)', ['form-pages', `${other}/old/page.jpg`]);
  await db.query('select set_config($1,$2,false)', ['test.uid', owner]);
  for (const [manage, superUser] of [[true, false], [true, true], [false, false]]) {
    await db.query("select set_config('test.manage',$1,false), set_config('test.super',$2,false)", [String(manage), String(superUser)]);
    await db.exec('set role authenticated');
    try {
      const upload = () => db.query('insert into storage.objects values ($1,$2)', ['form-pages', `${owner}/guide/page.jpg`]);
      if (manage) {
        await upload();
        assert.equal((await db.query('delete from storage.objects where name=$1 returning name', [`${owner}/guide/page.jpg`])).rows.length, 1);
      } else {
        await assert.rejects(upload(), /row-level security/);
      }
      await assert.rejects(db.query('insert into storage.objects values ($1,$2)', ['form-pages', `${other}/guide/page.jpg`]), /row-level security/);
      await assert.rejects(db.query('insert into storage.objects values ($1,$2)', ['unrelated', `${owner}/guide/page.jpg`]), /row-level security/);
      if (!superUser) assert.equal((await db.query('delete from storage.objects where name=$1 returning name', [`${other}/old/page.jpg`])).rows.length, 0);
      assert.equal((await db.query('select * from storage.objects')).rows.length, 1, 'Stored pages remain readable');
    } finally { await db.exec('reset role'); }
  }
  console.log('PASS: Admin and Super User page uploads, own-file cleanup, foreign-path denial, non-admin denial, unrelated bucket isolation and migration rerun.');
} finally { await db.close(); }
