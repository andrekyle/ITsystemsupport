import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create function public.current_tenant() returns text language sql as $$ select 'investec'::text $$;
    create table public.app_state (tenant_id text, user_id text, key text, value text, updated_at timestamptz);
    insert into public.app_state values ('investec','admin','itss.profiles','[{"id":"deleted"},{"id":"keep"}]',now());
    insert into public.app_state values ('discovery','admin','itss.profiles','[{"id":"deleted"}]',now());`);
  await db.exec(await readFile('supabase/migrations/20261210_deleted_profile_tombstones.sql', 'utf8'));
  await db.exec(`select public.record_deleted_profiles('investec', array['deleted']);`);
  const values = () => db.query<{value:string}>(`select value from public.app_state where tenant_id='investec' order by user_id`);
  assert.deepEqual(JSON.parse((await values()).rows[0].value), [{id:'keep'}]);
  await db.exec(`update public.app_state set value='[{"id":"deleted"},{"id":"keep"}]' where tenant_id='investec';
    insert into public.app_state values ('investec','stale-device','itss.profiles','[{"id":"deleted"},{"id":"new"}]',now());`);
  assert.deepEqual((await values()).rows.map(r=>JSON.parse(r.value)), [[{id:'keep'}],[{id:'new'}]]);
  assert.deepEqual(JSON.parse((await db.query<{value:string}>(`select value from public.app_state where tenant_id='discovery'`)).rows[0].value), [{id:'deleted'}]);
  await assert.rejects(db.exec(`set role authenticated; select public.record_deleted_profiles('investec',array['keep']);`));
  console.log('Deletion markers prevent stale updates and inserts, preserve other tenants, and reject unprivileged deletion.');
} finally { await db.close(); }
