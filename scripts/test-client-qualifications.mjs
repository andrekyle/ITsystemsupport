import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
try {
 await db.exec(`create role authenticated;
 create function public.current_tenant() returns text language sql stable as $$select current_setting('test.tenant',true)$$;
 create function public.can_manage_client_portal(target text) returns boolean language sql stable as $$select current_setting('test.admin',true)='yes' and target in ('investec','mpact')$$;
 create function public.client_portal_access(target text) returns boolean language sql stable as $$select target=current_setting('test.tenant',true)$$;
 create table public.shared_state(tenant_id text,key text,value text,primary key(tenant_id,key));
 create table public.app_state(tenant_id text,key text,value text,updated_at timestamptz);
 create table public.client_portal_learners(tenant_id text,learner_ref text,name text,progress_refs text[]);
 set test.tenant='investec';set test.admin='yes';`);
 const migration=readFileSync('supabase/migrations/20261215_client_qualifications.sql','utf8');
 await db.exec(migration);await db.exec(migration);
 await db.exec(readFileSync('supabase/migrations/20261215_client_curriculum_activity_completion.sql','utf8'));
 await db.exec(`set role authenticated;insert into public.client_portal_qualifications values('mpact','investec','custom-management','Snapshot','[{"id":"old","name":"Old module","units":[{"us":"1"}]}]',now());reset role;`);
 await db.query('insert into public.shared_state values ($1,$2,$3)', ['investec','itss.course.custom-management.shared',JSON.stringify({id:'custom-management',meta:{title:'Client management qualification'},modules:[{id:'m1',name:'Management practices',units:[{us:'123',privateLesson:'SECRET'}]}],learnerIds:['private-id']})]);
 await db.exec(`insert into public.client_portal_learners values('mpact','learner','Published learner',array['linked']),('investec','private','Other tenant',array[]::text[]);
 insert into public.app_state values
 ('investec','itss.progress.custom-management.linked','{"units":{"123":{"activities":{"POE Evidence":true},"privateAnswer":"SECRET"},"999":{"activities":{"POE Evidence":true}}}}',now()),
 ('investec','itss.progress.linked','{"units":{"123":{"activities":{"Lesson & Training Aids":true,"Formative Assessment":true,"Summative Assessment":true,"POE Evidence":true}}}}',now()+interval '1 day');
 insert into public.app_state values ('investec','itss.progress.custom-management.linked','{"units":{"123":{"activities":{"POE Evidence":false,"Lesson & Training Aids":true}}}}',now()+interval '2 days');
 set role authenticated;set test.tenant='mpact';set test.admin='no';`);
 const fetch=async tenant=>(await db.query('select public.client_portal_curriculum($1) as data',[tenant])).rows[0].data;
 const result=await fetch('mpact');
 assert.equal(result.title,'Client management qualification');assert.equal(result.modules[0].name,'Management practices');
 assert.deepEqual(result.modules[0].units,[{us:'123'}]);assert.equal(result.learners.length,1);
 assert.equal(result.learners[0].progress.units['123'].activities['POE Evidence'],true,'Newer partial records preserve recorded completion');
 assert.equal(result.learners[0].progress.units['123'].activities['Lesson & Training Aids'],true);
 assert.equal(result.learners[0].progress.units['123'].activities['Formative Assessment'],false,'Other course progress cannot inflate completion');
 assert.equal(result.learners[0].progress.units['999'],undefined);
 assert.ok(!JSON.stringify(result).includes('SECRET') && !JSON.stringify(result).includes('private-id'));
 await assert.rejects(fetch('investec'),/denied/);
 assert.equal((await db.query("update public.client_portal_qualifications set course_id='itss' returning tenant_id")).rows.length,0);
 await assert.rejects(db.exec("insert into public.client_portal_qualifications values('discovery','investec','itss','Injected','[]',now())"),/row-level security/);
 await db.exec(`reset role;update public.shared_state set value='{"deleted":true}' where key='itss.course.custom-management.shared';set role authenticated;`);
 assert.equal(await fetch('mpact'),null,'Deleted qualification has no default fallback');
 await db.exec(`reset role;delete from public.client_portal_qualifications;set role authenticated;`);
 assert.equal(await fetch('mpact'),null,'Unassigned client has no fallback');
 console.log('PASS: assigned client curriculum, live metadata, course-scoped progress, minimal data, tenant isolation and no default qualification.');
} finally {await db.close();}
