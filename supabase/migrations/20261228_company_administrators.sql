begin;

-- This protected grant is separate from editable profile labels and Super Users.
alter table public.qualification_administrators
  add column if not exists company_administration boolean not null default false;

create or replace function public.is_company_administrator()
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and exists (
    select 1 from public.qualification_administrators a
    where a.user_id=auth.uid() and a.tenant_id=public.current_tenant() and a.company_administration
  );
$$;
create or replace function public.can_manage_company_administration()
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and (public.is_admin() or public.is_company_administrator());
$$;

create or replace function public.sync_qualification_administrator(profile_owner uuid, profile_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare people jsonb; person jsonb; target_user uuid; tenant text := public.current_tenant();
begin
  if not public.is_admin() or public.is_client_portal() then
    raise exception 'Only the Super User can assign qualification administrators';
  end if;
  select s.value::jsonb into people from public.app_state s
    where s.tenant_id=tenant and s.user_id=profile_owner and s.key='itss.profiles';
  if jsonb_typeof(people) is distinct from 'array' then raise exception 'The saved profile could not be found'; end if;
  select p into person from jsonb_array_elements(people) p where p->>'id'=profile_id;
  if person is null then raise exception 'The saved profile could not be found'; end if;
  select u.id into target_user from auth.users u
    join public.account_tenants t on t.user_id=u.id and t.tenant_id=tenant
    where (nullif(person->>'cloudUserId','') is not null and u.id::text=person->>'cloudUserId')
      or (nullif(person->>'cloudUserId','') is null and lower(u.email)=lower(person->'enrolment'->>'email'));
  if target_user is null then return; end if;
  if person->>'role'='Admin' then
    insert into public.qualification_administrators(tenant_id,user_id,granted_by,company_administration)
      values(tenant,target_user,auth.uid(),coalesce(person->'staffRoles'='[]'::jsonb,false))
      on conflict(tenant_id,user_id) do update set
        company_administration=excluded.company_administration, granted_by=excluded.granted_by;
  else
    delete from public.qualification_administrators where tenant_id=tenant and user_id=target_user;
  end if;
end;
$$;

-- Reconcile only directories owned by an already trusted Super User.
do $$
declare state record; person jsonb;
begin
  for state in select s.* from public.app_state s join public.admins a
    on a.user_id=s.user_id and a.tenant_id=s.tenant_id where s.key='itss.profiles'
  loop
    for person in select p from jsonb_array_elements(state.value::jsonb) p
      where p->>'role'='Admin' and p->'staffRoles'='[]'::jsonb
    loop
      update public.qualification_administrators a set company_administration=true
      from auth.users u where a.tenant_id=state.tenant_id and a.user_id=u.id
        and ((nullif(person->>'cloudUserId','') is not null and u.id::text=person->>'cloudUserId')
          or (nullif(person->>'cloudUserId','') is null and lower(u.email)=lower(person->'enrolment'->>'email')));
    end loop;
  end loop;
end;
$$;

-- Allow company administration of ordinary users, without direct cross-account
-- writes or the ability to grant administrative authority or change login links.
create or replace function public.update_company_user_profile(profile_owner uuid, profile_id text, patch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare people jsonb; person jsonb; target_user uuid; tenant text := public.current_tenant();
begin
  if not public.is_company_administrator() then raise exception 'Company administration access is required.'; end if;
  if jsonb_typeof(patch) is distinct from 'object' or exists (
    select 1 from jsonb_object_keys(patch) k where k not in ('name','role','staffRoles','cohortId','enrolment','passwordHash','avatar')
  ) then raise exception 'This profile change requires the Super User.'; end if;
  select value::jsonb into people from public.app_state
    where tenant_id=tenant and user_id=profile_owner and key='itss.profiles' for update;
  select p into person from jsonb_array_elements(people) p where p->>'id'=profile_id;
  if person is null then raise exception 'The saved profile could not be found.'; end if;
  select u.id into target_user from auth.users u join public.account_tenants t
    on t.user_id=u.id and t.tenant_id=tenant
    where u.id::text=person->>'cloudUserId'
      or (nullif(person->>'cloudUserId','') is null and lower(u.email)=lower(person->'enrolment'->>'email'));
  if person->>'role' in ('Admin','Super User')
    or exists(select 1 from public.admins where user_id=target_user and tenant_id=tenant)
    or exists(select 1 from public.qualification_administrators where user_id=target_user and tenant_id=tenant)
    or (patch ? 'role' and (patch->>'role' is null or patch->>'role' not in ('Learner','Facilitator','Assessor','Moderator')))
  then raise exception 'Only the Super User can change administrator accounts.'; end if;
  update public.app_state set value=(select jsonb_agg(case when p->>'id'=profile_id then p || patch else p end)::text
    from jsonb_array_elements(people) p), updated_at=now()
    where tenant_id=tenant and user_id=profile_owner and key='itss.profiles';
end;
$$;

-- Additional permissive read policy still obeys the existing restrictive scope.
create policy "company administrators read user directories" on public.app_state
  as permissive for select to authenticated using (
    tenant_id=public.current_tenant() and key='itss.profiles' and public.is_company_administrator()
  );

-- Keep existing reporting checks intact; trusted company grants also qualify.
create or replace function public.can_view_qualification_dashboards()
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and (public.can_manage_company_administration() or exists (
    select 1 from auth.users u join public.app_state a on a.user_id=u.id
      and a.tenant_id=public.current_tenant() and a.key='itss.profiles'
    where u.id=auth.uid() and u.raw_app_meta_data->>'provider_role'='Admin'
      and u.raw_app_meta_data->>'tenant_id'=public.current_tenant() and exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(a.value::jsonb)='array' then a.value::jsonb else '[]'::jsonb end) p
        where p->>'role'='Admin' and p->>'cloudUserId'=u.id::text
      )
  ));
$$;

drop policy if exists "scope learner state to assignments" on public.app_state;
create policy "scope learner state to assignments" on public.app_state
  as restrictive for select to authenticated using (
    tenant_id=public.current_tenant() and (
      public.is_admin() or user_id=auth.uid()
      or (key='itss.profiles' and public.is_company_administrator())
      or (public.can_view_qualification_dashboards() and key ~ '^itss\.(progress|poe|checklist)\.')
      or (key ~ '^itss\.(progress|poe|checklist|notes|noteorder|notetitles)\.'
        and public.can_access_assigned_learner(public.qualification_state_profile_id(key),user_id::text))
      or (key ~ '^itss\.lessonquiz\.[^.]+\.'
        and public.can_access_assigned_learner(public.qualification_state_profile_id(key),user_id::text))
    )
  );

drop policy if exists "admin inserts staff assignments" on public.shared_state;
create policy "admin inserts staff assignments" on public.shared_state as restrictive for insert to authenticated
  with check(key<>'itss.staff-assignments.shared' or public.can_manage_company_administration());
drop policy if exists "admin updates staff assignments" on public.shared_state;
create policy "admin updates staff assignments" on public.shared_state as restrictive for update to authenticated
  using(key<>'itss.staff-assignments.shared' or public.can_manage_company_administration())
  with check(key<>'itss.staff-assignments.shared' or public.can_manage_company_administration());
drop policy if exists "admin deletes staff assignments" on public.shared_state;
create policy "admin deletes staff assignments" on public.shared_state as restrictive for delete to authenticated
  using(key<>'itss.staff-assignments.shared' or public.can_manage_company_administration());

create or replace function public.can_manage_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_manage_company_administration() and (target_tenant=public.current_tenant()
    or (public.current_tenant()='investec' and target_tenant in ('mpact','honor')));
$$;

create or replace function public.can_preview_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and target_tenant in ('investec','discovery','mpact','honor')
    and (public.can_manage_client_portal(target_tenant)
      or (not public.is_company_administrator() and public.can_view_qualification_dashboards()));
$$;

revoke all on function public.is_company_administrator(),public.can_manage_company_administration(),public.update_company_user_profile(uuid,text,jsonb) from public,anon;
grant execute on function public.is_company_administrator(),public.can_manage_company_administration(),public.update_company_user_profile(uuid,text,jsonb) to authenticated;
create or replace function public.can_access_chat_group(p_group_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare target public.chat_groups; mine public.chat_group_members; context record;
begin
  if auth.uid() is null then return false; end if;
  select * into target from public.chat_groups where id=p_group_id and tenant_id=public.current_tenant();
  if not found then return false; end if;
  if target.kind='admin' then return coalesce(public.can_manage_company_administration(),false); end if;
  select * into mine from public.chat_group_members where group_id=p_group_id and user_id=auth.uid();
  if not found then return false; end if;
  select * into context from public.chat_profile_context(null,auth.uid());
  if context.profile_id is null or not coalesce(public.chat_course_user_member(context.profile_id,auth.uid(),target.course_id),false) then return false; end if;
  -- Recheck assignments and cohorts, including after a learner is moved.
  return not exists (
    select 1 from public.chat_group_members member
    left join lateral public.chat_profile_context(null,member.user_id) peer on true
    where member.group_id=p_group_id and member.user_id<>auth.uid()
      and (peer.profile_id is null or (
        not exists (select 1 from public.admins administrator where administrator.user_id=member.user_id and administrator.tenant_id=target.tenant_id)
        and not coalesce(public.chat_pair_allowed(context.profile_id,auth.uid(),peer.profile_id,member.user_id,target.course_id,context.cohort_id),false)
      ))
  );
end;
$$;

create or replace function public.ensure_admin_chat_group()
returns public.chat_groups language plpgsql security definer set search_path = '' as $$
declare result public.chat_groups;
begin
  if auth.uid() is null or not coalesce(public.can_manage_company_administration(),false) or public.current_tenant() is null then
    raise exception 'Only administrators can open the admin group.';
  end if;
  insert into public.chat_groups(tenant_id,name,kind,created_by)
    values(public.current_tenant(),'Admin group','admin',auth.uid()) on conflict (tenant_id) where kind='admin' do nothing;
  select * into result from public.chat_groups where tenant_id=public.current_tenant() and kind='admin';
  return result;
end;
$$;
notify pgrst, 'reload schema';
commit;
