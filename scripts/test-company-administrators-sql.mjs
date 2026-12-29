import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const ids = Object.fromEntries(['super','company','learner','foreign','staff','regular','delivery'].map((name,i) => [name, `00000000-0000-0000-0000-${String(i+1).padStart(12,'0')}`]));
try {
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb,raw_user_meta_data jsonb);
    create table account_tenants(user_id uuid,tenant_id text);
    create table admins(user_id uuid,tenant_id text);
    create table qualification_administrators(tenant_id text,user_id uuid,granted_by uuid,primary key(tenant_id,user_id));
    alter table qualification_administrators enable row level security;
    create table app_state(user_id uuid,tenant_id text,key text,value text,updated_at timestamptz default now());
    alter table app_state enable row level security;
    grant select,update on app_state to authenticated;
    create policy "read tenant" on app_state for select to authenticated using(tenant_id=current_setting('test.tenant'));
    create table shared_state(tenant_id text,key text,value text);
    alter table shared_state enable row level security;
    grant all on shared_state to authenticated;
    create policy "tenant shared" on shared_state for all to authenticated using(tenant_id=current_setting('test.tenant')) with check(tenant_id=current_setting('test.tenant'));
    create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
    create function current_tenant() returns text language sql stable as $$select current_setting('test.tenant')$$;
    create function is_client_portal() returns boolean language sql stable as $$select current_setting('test.portal')='yes'$$;
    create function is_admin() returns boolean language sql stable security definer as $$select exists(select 1 from public.admins where user_id=auth.uid() and tenant_id=public.current_tenant())$$;
    create function can_access_assigned_learner(text,text) returns boolean language sql stable as $$select false$$;
    create function qualification_state_profile_id(text) returns text language sql stable as $$select $1$$;
    create table chat_groups(id uuid primary key default gen_random_uuid(),tenant_id text,course_id text,name text,kind text,created_by uuid);
    create unique index chat_groups_one_admin on chat_groups(tenant_id) where kind='admin';
    create table chat_group_members(group_id uuid,user_id uuid,profile_id text);
    create function chat_profile_context(text,uuid) returns table(profile_id text,cohort_id text) language sql as $$select null::text,null::text$$;
    create function chat_course_user_member(text,uuid,text) returns boolean language sql as $$select false$$;
    create function chat_pair_allowed(text,uuid,text,uuid,text,text) returns boolean language sql as $$select false$$;
    grant usage on schema auth to authenticated;
    select set_config('test.tenant','investec',false),set_config('test.portal','no',false);
  `);
  for (const [name,id] of Object.entries(ids)) {
    await db.query('insert into auth.users values($1,$2,$3,$3)',[id,`${name}@example.invalid`,'{}']);
    await db.query('insert into account_tenants values($1,$2)',[id,name==='foreign'?'other':'investec']);
  }
  const company = {id:'company',name:'Company Admin',role:'Admin',staffRoles:[],cloudUserId:ids.company};
  const learner = {id:'learner',name:'Learner',role:'Learner',cohortId:'A',cloudUserId:ids.learner};
  const regular = {id:'regular',name:'Admin',role:'Admin',cloudUserId:ids.regular};
  const delivery = {...company,id:'delivery',name:'Finance manager',adminProfile:'delivery',cloudUserId:ids.delivery};
  await db.query('insert into admins values($1,$2)',[ids.super,'investec']);
  await db.query('insert into qualification_administrators values($1,$2,$3)', ['investec',ids.company,ids.super]);
  for (const [owner,people,tenant] of [[ids.super,[company,regular,delivery],'investec'],[ids.learner,[learner],'investec'],[ids.company,[company],'investec'],[ids.foreign,[learner],'other']]) {
    await db.query('insert into app_state(user_id,tenant_id,key,value) values($1,$2,$3,$4)',[owner,tenant,'itss.profiles',JSON.stringify(people)]);
  }
  await db.query('insert into app_state(user_id,tenant_id,key,value) values($1,$2,$3,$4)',[ids.learner,'investec','itss.progress.course.learner','{}']);
  await db.exec(readFileSync('supabase/migrations/20261228_company_administrators.sql','utf8'));
  async function as(name, action) {
    await db.query("select set_config('test.uid',$1,false),set_config('test.tenant',$2,false)",[ids[name],name==='foreign'?'other':'investec']);
    await db.exec('set role authenticated');
    try { await action(); } finally { await db.exec('reset role'); }
  }
  const allowed = async fn => (await db.query(`select public.${fn}() as allowed`)).rows[0].allowed;
  const patch = (owner, id, value) => db.query('select update_company_user_profile($1,$2,$3)',[owner,id,JSON.stringify(value)]);
  await as('super',async()=>{await db.query('select sync_qualification_administrator($1,$2)',[ids.super,'delivery']);});
  await as('delivery',async()=>{
    assert.equal(await allowed('can_manage_company_administration'),true,'Business Admin can manage delivery records');
    assert.equal(await allowed('can_view_qualification_dashboards'),true,'Business Admin can view reporting');
    assert.equal(await allowed('is_admin'),false,'Business Admin has no Super User authority');
    await patch(ids.learner,'learner',{cohortId:'Finance-reviewed'});
    await assert.rejects(patch(ids.learner,'learner',{role:'Admin'}),/Super User/);
    await assert.rejects(patch(ids.super,'company',{name:'Changed administrator'}),/Super User/);
    await assert.rejects(patch(ids.foreign,'learner',{name:'Other tenant'}),/could not be found/);
    await assert.rejects(db.query('select sync_qualification_administrator($1,$2)',[ids.learner,'learner']),/Super User/);
  });
  await as('company',async()=>{
    assert.equal(await allowed('is_company_administrator'),true,'Trusted backfill enables company admin');
    assert.equal(await allowed('is_admin'),false,'Company admin never gains Super User authority');
    assert.equal(await allowed('can_view_qualification_dashboards'),true);
    const rows=(await db.query('select * from app_state')).rows;
    assert(rows.some(row=>row.user_id===ids.learner && row.key.includes('progress')));
    assert(!rows.some(row=>row.tenant_id==='other'));
    await patch(ids.learner,'learner',{name:'Updated learner',cohortId:'B'});
    await assert.rejects(patch(ids.learner,'learner',{role:'Admin'}),/Super User/);
    await assert.rejects(patch(ids.learner,'learner',{cloudUserId:ids.super}),/Super User/);
    await assert.rejects(patch(ids.super,'company',{name:'Changed admin'}),/Super User/);
    await assert.rejects(patch(ids.foreign,'learner',{name:'Cross tenant'}),/could not be found/);
    await assert.rejects(db.query('select sync_qualification_administrator($1,$2)',[ids.learner,'learner']),/Super User/);
    await assert.rejects(db.query('insert into qualification_administrators values($1,$2,$3,true)',['investec',ids.learner,ids.company]),/permission denied/);
    await db.query('insert into shared_state values($1,$2,$3)',['investec','itss.staff-assignments.shared','{}']);
    assert.equal((await db.query("select can_manage_client_portal('mpact') as allowed")).rows[0].allowed,true);
    assert.equal((await db.query("select can_manage_client_portal('discovery') as allowed")).rows[0].allowed,false);
    await db.query('select ensure_admin_chat_group()');
  });
  const saved=(await db.query('select value from app_state where user_id=$1 and key=$2',[ids.learner,'itss.profiles'])).rows[0].value;
  assert.equal(JSON.parse(saved)[0].cohortId,'B');
  for (const name of ['learner','foreign','regular']) await as(name,async()=>{
    assert.equal(await allowed('is_company_administrator'),false);
    await assert.rejects(patch(ids.learner,'learner',{cohortId:'C'}),/access is required/);
    await assert.rejects(db.query('select ensure_admin_chat_group()'),/administrators/);
  });
  // Self-editing a label never creates a protected grant.
  await db.query('update app_state set value=$1 where user_id=$2',[JSON.stringify([{...company,id:'learner',cloudUserId:ids.learner}]),ids.learner]);
  await as('learner',async()=>assert.equal(await allowed('can_manage_company_administration'),false));
  await db.query("select set_config('test.portal','yes',false)");
  await as('company',async()=>assert.equal(await allowed('is_company_administrator'),false));
  await db.query("select set_config('test.portal','no',false)");
  await db.query('update app_state set value=$1 where user_id=$2',[JSON.stringify([{...company,staffRoles:['Facilitator']}]),ids.super]);
  await as('super',async()=>{ await db.query('select sync_qualification_administrator($1,$2)',[ids.super,'company']); });
  await as('company',async()=>assert.equal(await allowed('is_company_administrator'),false,'Role changes revoke company authority'));
  console.log('PASS: company grants, cohort updates, reporting, staff assignments, admin chat, tenant isolation, spoof denial, protected accounts and revocation.');
} finally { await db.close(); }
