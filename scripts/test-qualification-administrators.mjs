import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const ids = Object.fromEntries(['super', 'admin', 'learner', 'facilitator', 'foreign', 'portal', 'emailAdmin'].map((name, i) => [name, `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`]));
const person = (name, role = 'Admin') => ({ id: name, role, cloudUserId: ids[name] });
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email text, portal boolean default false);
    create table public.account_tenants (user_id uuid primary key, tenant_id text);
    create table public.admins (user_id uuid, tenant_id text);
    create table public.app_state (user_id uuid, tenant_id text, key text, value text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function public.current_tenant() returns text language sql stable security definer as $$ select tenant_id from public.account_tenants where user_id = auth.uid() $$;
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.admins where user_id = auth.uid() and tenant_id = public.current_tenant()) $$;
    create function public.is_client_portal() returns boolean language sql stable security definer as $$ select coalesce((select portal from auth.users where id = auth.uid()), false) $$;
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to authenticated;
    grant insert on storage.objects to authenticated;
  `);
  for (const [name, id] of Object.entries(ids)) {
    await db.query('insert into auth.users values ($1, $2, $3)', [id, `${name}@example.invalid`, name === 'portal']);
    await db.query('insert into account_tenants values ($1, $2)', [id, name === 'foreign' ? 'discovery' : 'investec']);
  }
  await db.query('insert into admins values ($1, $2)', [ids.super, 'investec']);
  const trusted = [person('admin'), person('foreign'), { id: 'emailAdmin', role: 'Admin', enrolment: { email: 'emailAdmin@example.invalid' } }, { id: 'learner', cloudUserId: ids.learner }];
  await db.query('insert into app_state values ($1, $2, $3, $4)', [ids.super, 'investec', 'itss.profiles', JSON.stringify(trusted)]);
  // A self-edited Admin profile is not an authoritative grant.
  await db.query('insert into app_state values ($1, $2, $3, $4)', [ids.learner, 'investec', 'itss.profiles', JSON.stringify([person('learner')])]);
  await db.exec(readFileSync('supabase/migrations/20261210_qualification_administrators.sql', 'utf8'));
  const seeded = await db.query('select user_id from qualification_administrators order by user_id');
  assert.deepEqual(seeded.rows.map(row => row.user_id), [ids.admin, ids.emailAdmin], 'Backfill only trusted Admin profiles in the same tenant');
  async function asUser(name, run) {
    await db.query("select set_config('test.uid', $1, false)", [ids[name]]);
    await db.exec('set role authenticated');
    try { await run(); } finally { await db.exec('reset role'); }
  }
  const canManage = async () => (await db.query('select can_manage_qualifications() as allowed')).rows[0].allowed;
  for (const name of ['super', 'admin', 'emailAdmin']) await asUser(name, async () => {
    assert.equal(await canManage(), true, `${name} can create qualifications`);
    await db.query('insert into storage.objects values ($1, $2)', ['course-covers', `investec/${name}/cover.jpg`]);
    await assert.rejects(db.query('insert into storage.objects values ($1, $2)', ['course-covers', `discovery/${name}/cover.jpg`]), /row-level security/);
  });
  for (const name of ['learner', 'facilitator', 'foreign', 'portal']) await asUser(name, async () => {
    assert.equal(await canManage(), false, `${name} has no qualification administration grant`);
    await assert.rejects(db.query('insert into storage.objects values ($1, $2)', ['course-covers', `investec/${name}/cover.jpg`]), /row-level security/);
    await assert.rejects(db.query('select sync_qualification_administrator($1, $2)', [ids.learner, 'learner']), /Only the Super User/);
    await assert.rejects(db.query('insert into qualification_administrators values ($1, $2, $3)', ['investec', ids[name], ids[name]]), /permission denied/);
  });
  await asUser('admin', async () => {
    assert.equal((await db.query('select is_admin() as allowed')).rows[0].allowed, false, 'Qualification Admin is not a Super User');
    await assert.rejects(db.query('select sync_qualification_administrator($1, $2)', [ids.learner, 'learner']), /Only the Super User/);
  });
  await asUser('super', async () => {
    await db.query('select sync_qualification_administrator($1, $2)', [ids.learner, 'learner']);
  });
  await asUser('learner', async () => { assert.equal(await canManage(), true, 'Explicit Super User grant takes effect'); });
  await db.query('update app_state set value = $1 where user_id = $2', [JSON.stringify([person('learner', 'Learner')]), ids.learner]);
  await asUser('super', async () => {
    await db.query('select sync_qualification_administrator($1, $2)', [ids.learner, 'learner']);
  });
  await asUser('learner', async () => { assert.equal(await canManage(), false, 'Role demotion revokes qualification access'); });
  // Even an explicit grant cannot allow a client portal identity into this flow.
  await db.query('insert into qualification_administrators values ($1, $2, $3)', ['investec', ids.portal, ids.super]);
  await asUser('portal', async () => { assert.equal(await canManage(), false); });
  console.log('PASS: trusted Admin grants, Super User separation, cross-tenant isolation, cover uploads, spoof denial, explicit grants, revocation and client portal denial.');
} finally { await db.close(); }
