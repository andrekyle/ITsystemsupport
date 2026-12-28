import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const staff = '00000000-0000-0000-0000-000000000001';
const owner = '00000000-0000-0000-0000-000000000002';
const admin = '00000000-0000-0000-0000-000000000003';
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
    create function public.current_tenant() returns text language sql stable as $$select current_setting('test.tenant')$$;
    create function public.is_admin() returns boolean language sql stable as $$select auth.uid()='${admin}'::uuid$$;
    create table public.shared_state(tenant_id text,key text,value text);
    create table public.app_state(tenant_id text,user_id uuid,key text,value text);
    create table public.enrolments(tenant_id text,profile_id text,course_id text);
    create function public.chat_course_key(text) returns text language sql immutable as $$select $1$$;
    create function public.chat_course_learner_enrolled(text,uuid,text) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.enrolments where tenant_id=public.current_tenant() and profile_id=$1 and course_id=$3)
    $$;
    create function public.chat_staff_assignment(text,uuid) returns jsonb language sql stable security definer as $$
      select coalesce(value::jsonb->$2::text,value::jsonb->$1,'{}'::jsonb) from public.shared_state
      where tenant_id=public.current_tenant() and key='itss.staff-assignments.shared'
    $$;
    create function public.chat_profile_context(text,uuid) returns table(role text,cohort_id text) language sql stable security definer as $$
      select p->>'role',p->>'cohortId' from public.app_state s cross join lateral jsonb_array_elements(s.value::jsonb) p
      where s.tenant_id=public.current_tenant() and s.key='itss.profiles' and p->>'id'=$1 limit 1
    $$;
    grant usage on schema auth to authenticated;
    grant select,update on public.shared_state to authenticated;
    alter table public.shared_state enable row level security;
    create policy tenant_read on public.shared_state for select to authenticated using (tenant_id=public.current_tenant());
    create policy admin_write on public.shared_state for update to authenticated using(public.is_admin()) with check(public.is_admin());
    set test.uid='${staff}';set test.tenant='investec';
  `);
  const original = readFileSync('supabase/migrations/20261202_qualification_scoped_access.sql', 'utf8');
  const membership = original.match(/create or replace function public\.chat_course_user_member\([\s\S]*?\$\$;/i)?.[0];
  assert.ok(membership);
  // Membership depends on the helper replaced by this migration.
  await db.exec("create function public.chat_staff_course_assignment(text,uuid,text) returns jsonb language sql as $$select '{}'::jsonb$$");
  await db.exec(membership);
  const sql = readFileSync('supabase/migrations/20261228_all_cohort_access.sql', 'utf8');
  await db.exec(sql); await db.exec(sql);
  const people = [
    { id:'staff',role:'Facilitator',cloudUserId:staff },
    { id:'assigned',role:'Learner',cloudUserId:owner,cohortId:'A' },
    { id:'future',role:'Learner',cloudUserId:owner,cohortId:'B' },
    { id:'other-course',role:'Learner',cloudUserId:owner,cohortId:'C' },
    { id:'other-staff',role:'Assessor',cloudUserId:admin },
  ];
  await db.query('insert into public.app_state values ($1,$2,$3,$4)', ['investec',owner,'itss.profiles',JSON.stringify(people)]);
  await db.exec("insert into public.enrolments values ('investec','assigned','itss'),('investec','future','itss'),('investec','other-course','genman')");
  const assignment = {courseIds:['itss'],learnerIds:['assigned'],courseAssignments:{itss:{learnerIds:['assigned'],cohortRoles:{A:['Facilitator']}}}};
  async function grant(allCohorts) {
    await db.exec('reset role');
    await db.query('delete from public.shared_state');
    await db.query('insert into public.shared_state values ($1,$2,$3)', ['investec','itss.staff-assignments.shared',JSON.stringify({[staff]:{...assignment,allCohorts},[admin]:assignment})]);
    await db.exec('set role authenticated');
  }
  const allowed = async id => (await db.query('select public.can_access_assigned_learner($1,$2) as ok',[id,owner])).rows[0].ok;
  const chat = async id => (await db.query('select public.chat_staff_assigned_to_learner($1,$2,$3,$4,$5) as ok',['staff',staff,id,owner,'itss'])).rows[0].ok;
  await grant(false);
  assert.equal(await allowed('assigned'),true); assert.equal(await allowed('future'),false); assert.equal(await chat('future'),false);
  await grant(true);
  assert.equal(await allowed('future'),true); assert.equal(await chat('future'),true);
  assert.equal(await allowed('other-course'),false); assert.equal(await chat('other-course'),false);
  assert.equal(await allowed('missing'),false);
  assert.equal((await db.query('select public.is_admin() as ok')).rows[0].ok,false,'No administrator powers');
  assert.equal((await db.query('select public.can_access_delivery_staff($1,$2) as ok',['other-staff',admin])).rows[0].ok,true);
  let resolved = (await db.query('select public.current_staff_assignment() as assignment')).rows[0].assignment;
  assert.deepEqual(resolved.learnerIds.sort(),['assigned','future']);
  // This cohort/learner did not exist when the grant was saved.
  await db.exec('reset role');
  await db.query('update public.app_state set value=$1 where key=$2',[JSON.stringify([...people,{id:'new',role:'Learner',cloudUserId:owner,cohortId:'New cohort'}]),'itss.profiles']);
  await db.exec("insert into public.enrolments values ('investec','new','itss');set role authenticated");
  assert.equal(await allowed('new'),true);
  resolved = (await db.query('select public.current_staff_assignment() as assignment')).rows[0].assignment;
  assert.ok(resolved.learnerIds.includes('new'));
  await db.query("update public.shared_state set value='{}'");
  assert.equal(await allowed('future'),true,'Staff cannot overwrite protected assignments');
  await db.exec("set test.tenant='mpact'");
  assert.equal(await allowed('future'),false,'Tenant isolation');
  await db.exec("set test.tenant='investec'");
  await grant('true'); assert.equal(await allowed('future'),false,'String values do not grant access');
  await grant(false); assert.equal(await allowed('future'),false); assert.equal(await allowed('assigned'),true);
  console.log('PASS: database all-cohort access, future enrolments, assigned qualifications, chat scope, leaderboard roster, revocation, strict booleans, tenant isolation, and protected assignment writes.');
} finally { await db.close(); }
