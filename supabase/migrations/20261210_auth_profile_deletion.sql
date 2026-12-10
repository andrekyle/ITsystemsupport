-- Deleting a login in Supabase must also retire its cached app identities.
-- Run after 20261210_deleted_profile_tombstones.sql.
create or replace function public.retire_deleted_auth_profiles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  snapshot record;
  people jsonb;
  person jsonb;
  identities jsonb := '{}'::jsonb;
  tenant text;
  ids text[];
begin
  -- BEFORE DELETE captures the account's own profiles before FK cascades.
  for snapshot in select tenant_id, user_id, value from public.app_state
    where key = 'itss.profiles'
  loop
    begin people := snapshot.value::jsonb; exception when others then continue; end;
    if jsonb_typeof(people) is distinct from 'array' then continue; end if;
    for person in select * from jsonb_array_elements(people) loop
      if nullif(person->>'id', '') is null then continue; end if;
      if person->>'cloudUserId' = old.id::text or (
        snapshot.user_id = old.id
        and nullif(person->>'cloudUserId', '') is null
        and lower(person->'enrolment'->>'email') = lower(old.email)
      ) then
        identities := jsonb_set(identities, array[snapshot.tenant_id],
          coalesce(identities->snapshot.tenant_id, '[]'::jsonb) || jsonb_build_array(person->>'id'));
      end if;
    end loop;
  end loop;
  for tenant in select jsonb_object_keys(identities) loop
    select array_agg(distinct id) into ids from jsonb_array_elements_text(identities->tenant) p(id);
    perform public.record_deleted_profiles(tenant, ids);
  end loop;
  return old;
end;
$$;
revoke all on function public.retire_deleted_auth_profiles() from public, anon, authenticated;
drop trigger if exists retire_deleted_auth_profiles on auth.users;
create trigger retire_deleted_auth_profiles before delete on auth.users
for each row execute function public.retire_deleted_auth_profiles();
