import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const admin = '11111111-1111-4111-8111-111111111111';
const learner = '22222222-2222-4222-8222-222222222222';
try {
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create table auth.users(id uuid, raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
    create function public.current_tenant() returns text language sql stable as $$select current_setting('test.tenant')$$;
    create function public.is_admin() returns boolean language sql stable as $$select false$$;
    create function public.is_client_portal() returns boolean language sql stable as $$select current_setting('test.client')='yes'$$;
    create function public.current_staff_assignment() returns jsonb language sql stable as $$select '{}'::jsonb$$;
    create function public.current_learner_chat_profile() returns table(profile_id text,cohort_id text) language sql stable as $$select null::text,null::text where false$$;
    create function public.cohort_profile_xp(jsonb) returns integer language sql stable as $$select 75$$;
    create function public.can_access_assigned_learner(text,text) returns boolean language sql stable as $$select false$$;
    create function public.can_access_delivery_staff(text,text) returns boolean language sql stable as $$select false$$;
    create function public.chat_course_learner_enrolled(text,uuid,text) returns boolean language sql stable as $$select false$$;
    create function public.qualification_state_profile_id(text) returns text language sql stable as $$select $1$$;
    create table public.app_state(tenant_id text,user_id uuid,key text,value text,updated_at timestamptz default now());
    alter table public.app_state enable row level security;
    grant select on public.app_state to authenticated;
    create policy tenant_read on public.app_state for select to authenticated using(tenant_id=public.current_tenant());
    set test.uid='${admin}'; set test.tenant='investec'; set test.client='no';
  `);
  await db.query('insert into auth.users values ($1,$2),($3,$4)', [admin, {provider_role:'Admin',tenant_id:'investec'},learner,{tenant_id:'investec'}]);
  await db.query('insert into public.app_state(tenant_id,user_id,key,value) values ($1,$2,$3,$4),($1,$5,$3,$6)', ['investec',admin,'itss.profiles',JSON.stringify([{id:'admin',role:'Admin',cloudUserId:admin}]),learner,JSON.stringify([{id:'learner',role:'Learner',name:'Learner',cloudUserId:learner}])]);
  await db.exec(`insert into public.app_state(tenant_id,user_id,key,value) values
    ('investec','${learner}','itss.progress.learner','{}'),
    ('investec','${learner}','itss.progress.other-course.learner','{}'),
    ('mpact','${learner}','itss.progress.learner','{}');`);
  const migration = readFileSync('supabase/migrations/20261215_admin_qualification_dashboard_access.sql','utf8');
  await db.exec(migration); await db.exec(migration);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select public.can_view_qualification_dashboards() as ok')).rows[0].ok,true);
  assert.equal((await db.query('select public.is_admin() as ok')).rows[0].ok,false,'Super User powers unchanged');
  assert.equal((await db.query('select * from public.cohort_leaderboard()')).rows.length,1);
  assert.equal((await db.query("select * from public.app_state where key like 'itss.progress.%'")).rows.length,2,'All qualification progress readable, other tenant excluded');
  assert.ok((await db.query("select * from public.visible_profiles('other-course')")).rows.length>=1);
  await db.exec("set test.client='yes'");
  assert.equal((await db.query('select public.can_view_qualification_dashboards() as ok')).rows[0].ok,false);
  await db.exec("set test.client='no';set test.tenant='mpact'");
  assert.equal((await db.query('select public.can_view_qualification_dashboards() as ok')).rows[0].ok,false);
  await db.exec(`reset role;set test.tenant='investec';set test.uid='${learner}'`);
  await db.query("update public.app_state set value=$1 where user_id=$2 and key='itss.profiles'",[JSON.stringify([{role:'Admin',cloudUserId:learner}]),learner]);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select public.can_view_qualification_dashboards() as ok')).rows[0].ok,false,'Self-edited Admin profile does not grant access');
  await assert.rejects(db.query('select * from public.cohort_leaderboard()'),/administrator/);
  console.log('PASS: verified Admin reporting, all qualifications, tenant isolation, client exclusion and forged-role rejection.');
} finally { await db.close(); }
