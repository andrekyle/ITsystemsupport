-- Qualification administration is distinct from the designated Super User.
-- Grants are issued only by a server-verified Super User, never by a user's
-- own editable profile or JWT user_metadata.
create table if not exists public.qualification_administrators (
  tenant_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  primary key (tenant_id, user_id)
);
alter table public.qualification_administrators enable row level security;
revoke all on public.qualification_administrators from public, anon, authenticated;

create or replace function public.can_manage_qualifications()
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and (
    public.is_admin() or exists (
      select 1 from public.qualification_administrators a
      where a.user_id = auth.uid() and a.tenant_id = public.current_tenant()
    )
  );
$$;
revoke all on function public.can_manage_qualifications() from public, anon;
grant execute on function public.can_manage_qualifications() to authenticated;

-- Called after the Super User saves an account role. Resolve the target from
-- its saved profile and immutable tenant membership, not a supplied auth ID.
create or replace function public.sync_qualification_administrator(profile_owner uuid, profile_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  people jsonb;
  person jsonb;
  target_user uuid;
  tenant text := public.current_tenant();
begin
  if not public.is_admin() or public.is_client_portal() then
    raise exception 'Only the Super User can assign qualification administrators';
  end if;
  select s.value::jsonb into people from public.app_state s
    where s.tenant_id = tenant and s.user_id = profile_owner and s.key = 'itss.profiles';
  if jsonb_typeof(people) is distinct from 'array' then
    raise exception 'The saved profile could not be found';
  end if;
  select p into person from jsonb_array_elements(people) p where p->>'id' = profile_id;
  if person is null then raise exception 'The saved profile could not be found'; end if;
  select u.id into target_user from auth.users u
    join public.account_tenants t on t.user_id = u.id and t.tenant_id = tenant
    where (nullif(person->>'cloudUserId', '') is not null and u.id::text = person->>'cloudUserId')
       or (nullif(person->>'cloudUserId', '') is null
         and lower(u.email) = lower(person->'enrolment'->>'email'));
  -- Local profiles without a login do not grant cloud capabilities.
  if target_user is null then return; end if;
  if person->>'role' = 'Admin' then
    insert into public.qualification_administrators (tenant_id, user_id, granted_by)
      values (tenant, target_user, auth.uid()) on conflict (tenant_id, user_id) do nothing;
  else
    delete from public.qualification_administrators where tenant_id = tenant and user_id = target_user;
  end if;
end;
$$;
revoke all on function public.sync_qualification_administrator(uuid, text) from public, anon;
grant execute on function public.sync_qualification_administrator(uuid, text) to authenticated;

-- Backfill only profiles stored by the trusted Super User. A self-edited Admin
-- role in another account's app_state must never grant server permissions.
do $$
declare state record; people jsonb; person jsonb;
begin
  for state in select s.* from public.app_state s
    join public.admins a on a.user_id = s.user_id and a.tenant_id = s.tenant_id
    where s.key = 'itss.profiles'
  loop
    begin people := state.value::jsonb; exception when others then continue; end;
    if jsonb_typeof(people) is distinct from 'array' then continue; end if;
    for person in select * from jsonb_array_elements(people) loop
      if person->>'role' is distinct from 'Admin' then continue; end if;
      insert into public.qualification_administrators (tenant_id, user_id, granted_by)
        select state.tenant_id, u.id, state.user_id from auth.users u
        join public.account_tenants t on t.user_id = u.id and t.tenant_id = state.tenant_id
        where (nullif(person->>'cloudUserId', '') is not null and u.id::text = person->>'cloudUserId')
           or (nullif(person->>'cloudUserId', '') is null
             and lower(u.email) = lower(person->'enrolment'->>'email'))
        on conflict (tenant_id, user_id) do nothing;
    end loop;
  end loop;
end;
$$;

drop policy if exists "Administrators upload tenant course covers" on storage.objects;
create policy "Administrators upload tenant course covers" on storage.objects
for insert to authenticated with check (
  bucket_id = 'course-covers' and public.can_manage_qualifications()
  and (storage.foldername(name))[1] = public.current_tenant()
);

notify pgrst, 'reload schema';
