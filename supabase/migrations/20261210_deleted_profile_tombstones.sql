-- Keep deleted identities out of whole-directory snapshots uploaded by old devices.
create table if not exists public.deleted_profiles (
  tenant_id text not null,
  profile_id text not null,
  deleted_at timestamptz not null default now(),
  primary key (tenant_id, profile_id)
);
alter table public.deleted_profiles enable row level security;
revoke all on public.deleted_profiles from public, anon, authenticated;
grant select on public.deleted_profiles to authenticated;
grant all on public.deleted_profiles to service_role;
create policy "read tenant deleted profiles" on public.deleted_profiles for select
  to authenticated using (tenant_id = public.current_tenant());

create or replace function public.strip_deleted_profiles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare profiles jsonb;
begin
  if new.key <> 'itss.profiles' then return new; end if;
  profiles := new.value::jsonb;
  if jsonb_typeof(profiles) <> 'array' then return new; end if;
  select coalesce(jsonb_agg(p.value order by p.ordinality), '[]'::jsonb) into profiles
  from jsonb_array_elements(profiles) with ordinality p
  where not exists (select 1 from public.deleted_profiles d
    where d.tenant_id = new.tenant_id and d.profile_id = p.value->>'id');
  new.value := profiles::text;
  return new;
end;
$$;
revoke all on function public.strip_deleted_profiles() from public, anon, authenticated;
create trigger strip_deleted_profiles before insert or update on public.app_state
for each row execute function public.strip_deleted_profiles();

create or replace function public.record_deleted_profiles(target_tenant text, profile_ids text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.deleted_profiles (tenant_id, profile_id)
    select target_tenant, id from unnest(profile_ids) id on conflict do nothing;
  -- The trigger removes matches from every saved account in the same transaction.
  update public.app_state set value = value, updated_at = now()
    where tenant_id = target_tenant and key = 'itss.profiles';
end;
$$;
revoke all on function public.record_deleted_profiles(text, text[]) from public, anon, authenticated;
grant execute on function public.record_deleted_profiles(text, text[]) to service_role;
