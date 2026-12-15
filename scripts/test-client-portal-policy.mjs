import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const staff='00000000-0000-0000-0000-000000000001';
const client='00000000-0000-0000-0000-000000000002';
const other='00000000-0000-0000-0000-000000000003';
try {
  await db.exec(`create role authenticated; create schema auth; create schema storage;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb default '{}');
    create table public.account_tenants(user_id uuid primary key references auth.users(id),tenant_id text check(tenant_id in ('investec','discovery')));
    insert into auth.users(id) values('${staff}'),('${client}'),('${other}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb$$;
    create function public.current_tenant() returns text language sql stable as $$select coalesce(auth.jwt()->'app_metadata'->>'tenant_id','investec')$$;
    create function public.is_admin() returns boolean language sql stable as $$select current_setting('test.admin',true)='yes'$$;
    grant usage on schema auth,storage to authenticated;
    create table public.app_state(key text,tenant_id text,value text,user_id uuid);
    alter table public.app_state enable row level security;
    grant all on public.app_state to authenticated;
    create policy legacy on public.app_state for all to authenticated using(true) with check(true);
    insert into public.app_state(key,tenant_id,value) values('private.staff.data','investec','secret');
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant all on storage.objects to authenticated;
    create policy legacy_files on storage.objects for all to authenticated using(true) with check(true);
    create function storage.foldername(path text) returns text[] language sql immutable as $$select string_to_array(path,'/')$$;`);
  await db.exec(readFileSync('supabase/migrations/20261117_client_portal.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261117_client_portal_bbbee.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261209_provider_admin_portal_preview.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261211_mpact_client_portal.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261215_mpact_regional_documents.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261215_mpact_regional_documents.sql','utf8')); // Safe migration rerun.
  await db.exec(`insert into public.client_portal_accounts(user_id,tenant_id,display_name,email) values
    ('${client}','investec','Investec Client','client@example.test'),('${other}','discovery','Discovery Client','other@example.test');
    insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('investec','a','Alice','ITSS'),('discovery','b','Bob','ITSS');
    insert into public.client_portal_documents(tenant_id,title,category,filename,storage_path,file_size,published) values
    ('investec','Published','Evidence','one.pdf','investec/published.pdf',1,true),
    ('investec','Draft','Evidence','draft.pdf','investec/draft.pdf',1,false),
    ('discovery','Other','Evidence','other.pdf','discovery/other.pdf',1,true);
    insert into storage.objects(bucket_id,name) values('client-evidence','investec/published.pdf'),('client-evidence','investec/draft.pdf'),('client-evidence','discovery/other.pdf'),('files','investec/private.pdf');
    set role authenticated; set test.uid='${client}'; set test.admin='no'; set test.jwt='{"app_metadata":{"tenant_id":"investec","portal_role":"client"}}';`);
  assert.equal((await db.query('select * from public.client_portal_learners')).rows.length,1);
  assert.equal((await db.query('select * from public.client_portal_documents')).rows.length,1);
  assert.equal((await db.query('select * from storage.objects')).rows.length,1);
  assert.equal((await db.query('select * from public.app_state')).rows.length,0);
  await assert.rejects(db.exec("insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('investec','x','Injected','ITSS')"),/row-level security/);
  await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('client-evidence','investec/evil')"),/row-level security/);
  assert.equal((await db.query(`update public.client_portal_accounts set enabled=false where user_id='${client}' returning user_id`)).rows.length,0);
  assert.equal((await db.query("update public.client_portal_documents set published=true returning id")).rows.length,0);
  // A changed tenant claim cannot redirect an existing client's membership.
  await db.exec(`set test.jwt='{"app_metadata":{"tenant_id":"discovery","portal_role":"client"}}';`);
  assert.equal((await db.query('select name from public.client_portal_learners')).rows[0].name,'Alice');
  await db.exec(`reset role; update public.client_portal_accounts set enabled=false where user_id='${client}'; set role authenticated;`);
  assert.equal((await db.query('select * from public.client_portal_documents')).rows.length,0);
  assert.equal((await db.query('select * from storage.objects')).rows.length,0);
  assert.equal((await db.query('select * from public.app_state')).rows.length,0);
  // Provider administration remains available for its own tenant.
  await db.exec(`set test.uid='${staff}'; set test.admin='yes'; set test.jwt='{"app_metadata":{"tenant_id":"investec"}}';`);
  assert.equal((await db.query('select * from public.client_portal_documents')).rows.length,2);
  assert.equal((await db.query('select * from public.app_state')).rows.length,1);
  await db.exec(`insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('investec','c','Carol','ITSS')`);
  await assert.rejects(db.exec("insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('discovery','d','Forbidden','ITSS')"),/row-level security/);
  // Ordinary Admin preview needs both a server grant and a current linked role.
  await db.exec(`reset role;
    insert into public.app_state(key,tenant_id,user_id,value) values
      ('itss.profiles','investec','${staff}','[{"role":"Admin","cloudUserId":"${staff}"}]');
    set role authenticated; set test.admin='no';
    set test.jwt='{"app_metadata":{"tenant_id":"investec"},"user_metadata":{"provider_role":"Admin"}}';`);
  assert.equal((await db.query("select public.can_preview_client_portal('investec') as allowed")).rows[0].allowed,false);
  await db.exec(`reset role; update auth.users set raw_app_meta_data='{"tenant_id":"investec","provider_role":"Admin"}' where id='${staff}'; set role authenticated;`);
  assert.equal((await db.query("select public.can_preview_client_portal('investec') as allowed")).rows[0].allowed,true);
  assert.equal((await db.query("select public.can_preview_client_portal('discovery') as allowed")).rows[0].allowed,false);
  assert.equal((await db.query('select * from public.client_portal_learners')).rows.length,2);
  assert.equal((await db.query('select * from public.client_portal_documents')).rows.length,1);
  assert.equal((await db.query("select * from storage.objects where bucket_id='client-evidence'")).rows.length,1);
  await assert.rejects(db.exec("insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('investec','x','Forbidden','ITSS')"),/row-level security/);
  await db.exec(`reset role; update public.app_state set value='[{"role":"Learner","cloudUserId":"${staff}"}]' where user_id='${staff}'; set role authenticated;`);
  assert.equal((await db.query("select public.can_preview_client_portal('investec') as allowed")).rows[0].allowed,false);
  const mpact='00000000-0000-0000-0000-000000000004';
  await db.exec(`reset role;
    insert into auth.users(id) values('${mpact}');
    insert into public.account_tenants(user_id,tenant_id) values('${mpact}','mpact');
    insert into public.client_portal_accounts(user_id,tenant_id,display_name,email) values('${mpact}','mpact','Mpact','mpact@example.test');
    insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('mpact','m','Mpact Learner','Mpact Programme');
    insert into public.client_portal_documents(tenant_id,title,category,filename,storage_path,file_size,published) values
      ('mpact','Mpact Published','Reports','report.pdf','mpact/report.pdf',1,true),
      ('mpact','Mpact Draft','Reports','draft.pdf','mpact/draft.pdf',1,false);
    insert into storage.objects(bucket_id,name) values('client-evidence','mpact/report.pdf'),('client-evidence','mpact/draft.pdf');
    set role authenticated; set test.uid='${mpact}'; set test.admin='no';
    set test.jwt='{"app_metadata":{"tenant_id":"mpact","portal_role":"client"}}';`);
  assert.deepEqual((await db.query('select name from public.client_portal_learners')).rows.map(r=>r.name),['Mpact Learner']);
  assert.deepEqual((await db.query('select title from public.client_portal_documents')).rows.map(r=>r.title),['Mpact Published']);
  assert.deepEqual((await db.query('select name from storage.objects')).rows.map(r=>r.name),['mpact/report.pdf']);
  assert.equal((await db.query('select * from public.app_state')).rows.length,0);
  assert.equal((await db.query("select public.can_manage_client_portal('mpact') as allowed")).rows[0].allowed,false);
  await assert.rejects(db.exec("insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('mpact','x','Injected','ITSS')"),/row-level security/);
  await db.exec(`set test.uid='${staff}'; set test.admin='yes'; set test.jwt='{"app_metadata":{"tenant_id":"investec"}}';`);
  assert.equal((await db.query("select public.can_manage_client_portal('mpact') as allowed")).rows[0].allowed,true);
  assert.equal((await db.query("select public.can_manage_client_portal('discovery') as allowed")).rows[0].allowed,false);
  assert.equal((await db.query("select * from public.client_portal_documents where tenant_id='mpact'")).rows.length,2);
  assert.equal((await db.query("select * from storage.objects where name like 'mpact/%'")).rows.length,2);
  await db.exec("update public.client_portal_accounts set enabled=false where tenant_id='mpact'");
  await db.exec(`set test.uid='${mpact}'; set test.admin='no'; set test.jwt='{"app_metadata":{"tenant_id":"mpact","portal_role":"client"}}';`);
  assert.equal((await db.query('select * from public.client_portal_documents')).rows.length,0);
  // Regional document uploads require a provider-issued, revocable permission.
  await db.exec(`reset role; update public.client_portal_accounts set enabled=true where user_id='${mpact}'; set role authenticated;`);
  assert.equal((await db.query('select public.can_manage_mpact_documents() as allowed')).rows[0].allowed,false);
  assert.equal((await db.query(`update public.client_portal_accounts set can_upload_documents=true where user_id='${mpact}' returning user_id`)).rows.length,0);
  await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('client-evidence','mpact/regional/learner/denied.pdf')"),/row-level security/);
  await db.exec(`set test.uid='${staff}'; set test.admin='yes'; set test.jwt='{"app_metadata":{"tenant_id":"investec"}}';
    update public.client_portal_accounts set can_upload_documents=true where user_id='${mpact}';
    set test.uid='${mpact}'; set test.admin='no'; set test.jwt='{"app_metadata":{"tenant_id":"mpact","portal_role":"client"}}';`);
  assert.equal((await db.query('select public.can_manage_mpact_documents() as allowed')).rows[0].allowed,true);
  await db.exec("insert into storage.objects(bucket_id,name) values('client-evidence','mpact/regional/learner/file.pdf')");
  await db.exec("insert into public.client_portal_documents(tenant_id,title,category,filename,storage_path,file_size) values('mpact','Learner file','Evidence','file.pdf','mpact/regional/learner/file.pdf',1)");
  assert.equal((await db.query("select * from public.client_portal_documents where storage_path='mpact/regional/learner/file.pdf'")).rows.length,1);
  assert.equal((await db.query("select * from storage.objects where name='mpact/regional/learner/file.pdf'")).rows.length,1);
  assert.equal((await db.query("select * from public.client_portal_documents where storage_path='mpact/draft.pdf'")).rows.length,0);
  await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('client-evidence','investec/regional/evil.pdf')"),/row-level security/);
  await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('files','mpact/regional/evil.pdf')"),/row-level security/);
  await assert.rejects(db.exec("insert into public.client_portal_documents(tenant_id,title,category,filename,storage_path,file_size) values('mpact','Forbidden','Evidence','x.pdf','mpact/general/x.pdf',1)"),/row-level security/);
  await assert.rejects(db.exec("update public.client_portal_documents set storage_path='mpact/escape.pdf' where storage_path='mpact/regional/learner/file.pdf'"),/row-level security/);
  await db.exec("update public.client_portal_documents set published=true where storage_path='mpact/regional/learner/file.pdf'");
  await db.exec(`reset role; update public.client_portal_accounts set can_upload_documents=false where user_id='${mpact}'; set role authenticated;`);
  assert.equal((await db.query('select public.can_manage_mpact_documents() as allowed')).rows[0].allowed,false);
  assert.equal((await db.query("select * from public.client_portal_documents where storage_path='mpact/regional/learner/file.pdf'")).rows.length,1);
  assert.equal((await db.query("update public.client_portal_documents set published=false where storage_path='mpact/regional/learner/file.pdf' returning id")).rows.length,0);
  await db.exec(`reset role; update public.client_portal_accounts set can_upload_documents=true, enabled=false where user_id='${mpact}'; set role authenticated;`);
  assert.equal((await db.query('select public.can_manage_mpact_documents() as allowed')).rows[0].allowed,false);
  console.log('PASS: client isolation, regional uploads, publication, cross-tenant denial, permission delegation and revocation.');
  await db.exec('reset role');
  await db.exec(readFileSync('supabase/migrations/20261215_admin_client_portal_access.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261215_admin_client_portal_access.sql','utf8'));
  await db.exec(`update public.app_state set value='[{"role":"Admin","cloudUserId":"${staff}"}]' where user_id='${staff}';
    set role authenticated; set test.uid='${staff}'; set test.admin='no';
    set test.jwt='{"app_metadata":{"tenant_id":"investec"}}';`);
  for (const tenant of ['investec','discovery','mpact']) {
    assert.equal((await db.query(`select public.can_preview_client_portal('${tenant}') as allowed`)).rows[0].allowed,true);
    assert.equal((await db.query(`select public.can_manage_client_portal('${tenant}') as allowed`)).rows[0].allowed,false);
  }
  assert.equal((await db.query("select public.can_preview_client_portal('unknown') as allowed")).rows[0].allowed,false);
  assert.equal((await db.query("select * from public.client_portal_documents where tenant_id='discovery' and published")).rows.length,1);
  assert.equal((await db.query("select * from storage.objects where name='discovery/other.pdf'")).rows.length,1);
  assert.equal((await db.query("select * from public.client_portal_documents where not published")).rows.length,0);
  await assert.rejects(db.exec("insert into public.client_portal_learners(tenant_id,learner_ref,name,programme) values('discovery','denied','Denied','ITSS')"),/row-level security/);
  await db.exec(`reset role; update auth.users set raw_app_meta_data='{"tenant_id":"investec"}' where id='${staff}'; set role authenticated;`);
  assert.equal((await db.query("select public.can_preview_client_portal('discovery') as allowed")).rows[0].allowed,false);
  await db.exec(`set test.uid='${client}'; set test.jwt='{"app_metadata":{"tenant_id":"investec","portal_role":"client"},"user_metadata":{"provider_role":"Admin"}}';`);
  assert.equal((await db.query("select public.can_preview_client_portal('discovery') as allowed")).rows[0].allowed,false);
  console.log('PASS: verified Admins can open all client portals; draft, write and client isolation restrictions remain enforced.');
  await db.exec('reset role');
  await db.exec(readFileSync('supabase/migrations/20261215_shared_portal_documents.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261215_shared_portal_documents.sql','utf8'));
  assert.equal((await db.query('select * from public.client_portal_documents where not published')).rows.length,0);
  await db.exec(`insert into public.client_portal_documents(tenant_id,title,category,filename,storage_path,file_size,published)
    values('mpact','New upload','Evidence','new.pdf','mpact/regional/learner/new.pdf',1,false);
    insert into storage.objects(bucket_id,name) values('client-evidence','mpact/regional/learner/new.pdf');
    update public.client_portal_accounts set enabled=true, can_upload_documents=false where user_id='${mpact}';
    set role authenticated; set test.uid='${mpact}'; set test.admin='no';
    set test.jwt='{"app_metadata":{"tenant_id":"mpact","portal_role":"client"}}';`);
  assert.equal((await db.query("select * from public.client_portal_documents where tenant_id='mpact'")).rows.length,4);
  assert.equal((await db.query("select * from storage.objects where name like 'mpact/%'")).rows.length,4);
  assert.equal((await db.query("select * from public.client_portal_documents where tenant_id<>'mpact'")).rows.length,0);
  assert.equal((await db.query("select * from storage.objects where name like 'investec/%' or name like 'discovery/%'")).rows.length,0);
  assert.equal((await db.query("delete from storage.objects where name='mpact/regional/learner/new.pdf' returning id")).rows.length,0);
  await db.exec(`reset role; update auth.users set raw_app_meta_data='{"tenant_id":"investec","provider_role":"Admin"}' where id='${staff}';
    set role authenticated; set test.uid='${staff}'; set test.jwt='{"app_metadata":{"tenant_id":"investec"}}';`);
  assert.equal((await db.query("select * from public.client_portal_documents where tenant_id='mpact'")).rows.length,4);
  assert.equal((await db.query("select * from storage.objects where name like 'mpact/%'")).rows.length,4);
  await db.exec("set test.admin='yes'");
  assert.equal((await db.query("select * from public.client_portal_documents where tenant_id='mpact'")).rows.length,4);
  console.log('PASS: existing and new uploads visible to portal clients, Admins and Super User; other portals remain isolated.');
} finally { await db.close(); }
