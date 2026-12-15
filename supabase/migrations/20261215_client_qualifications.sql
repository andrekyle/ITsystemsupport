begin;
-- Required by the curriculum progress lookup, including on older databases.
alter table public.client_portal_learners
  add column if not exists progress_refs text[] not null default '{}';

create table if not exists public.client_portal_qualifications (
  tenant_id text primary key,
  source_tenant_id text not null,
  course_id text not null,
  title text not null,
  modules jsonb not null check (jsonb_typeof(modules) = 'array'),
  updated_at timestamptz not null default now()
);
alter table public.client_portal_qualifications enable row level security;
grant select, insert, update, delete on public.client_portal_qualifications to authenticated;
drop policy if exists "client qualification read" on public.client_portal_qualifications;
create policy "client qualification read" on public.client_portal_qualifications for select to authenticated
using (public.client_portal_access(tenant_id) or public.can_manage_client_portal(tenant_id));
drop policy if exists "client qualification management" on public.client_portal_qualifications;
create policy "client qualification management" on public.client_portal_qualifications for all to authenticated
using (public.can_manage_client_portal(tenant_id))
with check (public.can_manage_client_portal(tenant_id) and source_tenant_id = public.current_tenant());

create or replace function public.client_portal_curriculum(target_tenant text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare assignment public.client_portal_qualifications; source jsonb; module_list jsonb; result jsonb;
begin
  if not (public.client_portal_access(target_tenant) or public.can_manage_client_portal(target_tenant)) then
    raise exception 'Client portal access denied';
  end if;
  select * into assignment from public.client_portal_qualifications where tenant_id = target_tenant;
  if not found then return null; end if;
  select value::jsonb into source from public.shared_state
    where tenant_id = assignment.source_tenant_id and key = 'itss.course.' || assignment.course_id || '.shared';
  if source ->> 'deleted' = 'true' then return null; end if;
  -- Return curriculum labels and unit codes only, never course materials or enrolment lists.
  select coalesce(jsonb_agg(jsonb_build_object('id', coalesce(m.value->>'id',m.ordinality::text),
    'name', m.value->>'name', 'units', (
      select coalesce(jsonb_agg(jsonb_build_object('us',u.value->>'us') order by u.ordinality),'[]'::jsonb)
      from jsonb_array_elements(coalesce(m.value->'units','[]'::jsonb)) with ordinality u(value,ordinality)
    )) order by m.ordinality),'[]'::jsonb) into module_list
  from jsonb_array_elements(coalesce(source->'modules',assignment.modules)) with ordinality m(value,ordinality);

  with published as (
    select learner_ref, name, progress_refs from public.client_portal_learners where tenant_id = target_tenant
  ), sources as (
    select p.learner_ref, a.key, a.updated_at, a.value::jsonb as value
    from published p join public.app_state a on a.tenant_id = assignment.source_tenant_id
      and exists (select 1 from unnest(array_append(coalesce(p.progress_refs,'{}'::text[]),p.learner_ref)) ref
        where a.key = 'itss.progress.' || case when assignment.course_id = 'itss' then '' else assignment.course_id || '.' end || ref)
    where a.value ~ '^\s*\{'
  ), unit_snapshots as (
    select s.learner_ref, s.key as source_key, s.updated_at, u.key, u.value
    from sources s cross join lateral jsonb_each(coalesce(s.value->'units','{}'::jsonb)) u
    where exists(select 1 from jsonb_array_elements(module_list) m cross join lateral jsonb_array_elements(m->'units') cu where cu->>'us' = u.key)
  ), units as (
    -- Match the provider's evidence-preserving activity merge. A newer partial
    -- snapshot must not erase completion recorded in another saved copy.
    select distinct on (s.learner_ref,s.key) s.learner_ref, s.key,
      s.value || jsonb_build_object('activities', (
        select coalesce(jsonb_object_agg(a.activity,a.completed),'{}'::jsonb)
        from (
          select flags.key as activity, bool_or(flags.value = 'true'::jsonb) as completed
          from unit_snapshots other
          cross join lateral jsonb_each(coalesce(other.value->'activities','{}'::jsonb)) flags
          where other.learner_ref=s.learner_ref and other.key=s.key
          group by flags.key
        ) a
      )) as value
    from unit_snapshots s
    order by s.learner_ref,s.key,s.updated_at desc nulls last,s.source_key
  ), progress as (
    select p.learner_ref,p.name,jsonb_build_object('units',coalesce(jsonb_object_agg(u.key,
      jsonb_build_object(
        'activities',jsonb_build_object(
          'Lesson & Training Aids',coalesce(u.value->'activities'->'Lesson & Training Aids','false'::jsonb),
          'Formative Assessment',coalesce(u.value->'activities'->'Formative Assessment','false'::jsonb),
          'Summative Assessment',coalesce(u.value->'activities'->'Summative Assessment','false'::jsonb),
          'POE Evidence',coalesce(u.value->'activities'->'POE Evidence','false'::jsonb)),
        'quiz',jsonb_build_object('attempts',coalesce(u.value->'quiz'->'attempts','0'::jsonb)),
        'quizzes',coalesce((select jsonb_object_agg(q.key,jsonb_build_object('attempts',q.value->'attempts')) from jsonb_each(coalesce(u.value->'quizzes','{}'::jsonb)) q),'{}'::jsonb),
        'exercises',coalesce((select jsonb_object_agg(q.key,jsonb_build_object('attempts',q.value->'attempts')) from jsonb_each(coalesce(u.value->'exercises','{}'::jsonb)) q),'{}'::jsonb),
        'logbook',case when coalesce(u.value->'logbook','{}'::jsonb) <> '{}'::jsonb then '{"recorded":true}'::jsonb else '{}'::jsonb end
      )) filter(where u.key is not null),'{}'::jsonb)) as value
    from published p left join units u on u.learner_ref=p.learner_ref group by p.learner_ref,p.name
  )
  select jsonb_build_object('course_id',assignment.course_id,'title',coalesce(source->'meta'->>'title',assignment.title),
    'modules',module_list,'learners',coalesce((select jsonb_agg(jsonb_build_object('learner_ref',learner_ref,'name',name,'progress',value)) from progress),'[]'::jsonb)) into result;
  return result;
end;
$$;
revoke all on function public.client_portal_curriculum(text) from public;
grant execute on function public.client_portal_curriculum(text) to authenticated;
commit;
notify pgrst, 'reload schema';
