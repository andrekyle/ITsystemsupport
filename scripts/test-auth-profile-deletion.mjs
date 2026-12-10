import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const owner = '00000000-0000-0000-0000-000000000001';
const deleted = '00000000-0000-0000-0000-000000000002';
const live = '00000000-0000-0000-0000-000000000003';
try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function public.current_tenant() returns text language sql as $$ select 'investec'::text $$;
    create table public.app_state (tenant_id text, user_id uuid references auth.users(id) on delete cascade, key text, value text, updated_at timestamptz);
  `);
  for (const [id, email] of [[owner, 'owner@example.test'], [deleted, 'retired@example.test'], [live, 'live@example.test']]) {
    await db.query('insert into auth.users values ($1, $2)', [id, email]);
  }
  const cached = [
    { id: 'retired', name: 'Staff Member', cloudUserId: deleted },
    { id: 'retired-alias', cloudUserId: deleted },
    { id: 'live', name: 'Staff Member', cloudUserId: live },
    { id: 'unlinked-keep', enrolment: { email: 'retired@example.test' } },
  ];
  await db.query("insert into app_state values ('investec', $1, 'itss.profiles', $2, now())", [owner, JSON.stringify(cached)]);
  await db.query("insert into app_state values ('investec', $1, 'itss.profiles', $2, now())", [deleted, JSON.stringify([{ id: 'owned-legacy', enrolment: { email: 'retired@example.test' } }])]);
  await db.query("insert into app_state values ('discovery', $1, 'itss.profiles', $2, now())", [owner, JSON.stringify([{ id: 'retired', cloudUserId: live }])]);
  await db.exec(readFileSync('supabase/migrations/20261210_deleted_profile_tombstones.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261210_auth_profile_deletion.sql', 'utf8'));
  await db.exec(`begin; delete from auth.users where id = '${deleted}'; rollback;`);
  assert.equal((await db.query('select count(*)::int as n from deleted_profiles')).rows[0].n, 0, 'Rolled-back login deletion cannot leave permanent markers');
  await db.query('delete from auth.users where id = $1', [deleted]);
  const profiles = async () => JSON.parse((await db.query("select value from app_state where tenant_id='investec' and user_id=$1", [owner])).rows[0].value);
  assert.deepEqual((await profiles()).map(p => p.id), ['live', 'unlinked-keep'], 'Retire exact auth links, not matching names or unrelated email copies');
  assert.deepEqual((await db.query("select profile_id from deleted_profiles where tenant_id='investec' order by profile_id")).rows.map(row => row.profile_id), ['owned-legacy', 'retired', 'retired-alias'], 'Capture canonical profiles before owner cascade');
  await db.query("update app_state set value=$1 where tenant_id='investec' and user_id=$2", [JSON.stringify(cached), owner]);
  assert.deepEqual((await profiles()).map(p => p.id), ['live', 'unlinked-keep'], 'Old devices cannot restore deleted identities');
  const other = await db.query("select value from app_state where tenant_id='discovery'");
  assert.equal(JSON.parse(other.rows[0].value)[0].id, 'retired', 'Keep an unrelated identity in another tenant');
  await db.exec('set role authenticated');
  await assert.rejects(db.query('delete from auth.users where id=$1', [live]), /permission denied/);
  console.log('PASS: Supabase login deletion retires copied profiles, preserves live staff and other tenants, blocks stale restores, and rolls back atomically.');
} finally { await db.close(); }
