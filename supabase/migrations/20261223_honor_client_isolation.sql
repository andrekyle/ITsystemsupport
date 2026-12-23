begin;

-- HONOR is an independent client. Never copy or reassign MPACT publications.
alter table public.account_tenants drop constraint if exists account_tenants_tenant_id_check;
alter table public.account_tenants add constraint account_tenants_tenant_id_check
  check (tenant_id in ('investec', 'discovery', 'mpact', 'honor'));

create or replace function public.can_manage_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and public.is_admin()
    and (target_tenant = public.current_tenant()
      or (public.current_tenant() = 'investec' and target_tenant in ('mpact', 'honor')));
$$;
revoke all on function public.can_manage_client_portal(text) from public;
grant execute on function public.can_manage_client_portal(text) to authenticated;

create or replace function public.can_preview_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal()
    and target_tenant in ('investec', 'discovery', 'mpact', 'honor')
    and (public.is_admin() or exists (
      select 1 from auth.users u
      join public.app_state a on a.user_id = u.id
        and a.tenant_id = public.current_tenant() and a.key = 'itss.profiles'
      where u.id = auth.uid()
        and u.raw_app_meta_data->>'provider_role' = 'Admin'
        and u.raw_app_meta_data->>'tenant_id' = public.current_tenant()
        and exists (
          select 1 from jsonb_array_elements(a.value::jsonb) p
          where p->>'role' = 'Admin' and p->>'cloudUserId' = u.id::text
        )
    ));
$$;
revoke all on function public.can_preview_client_portal(text) from public;
grant execute on function public.can_preview_client_portal(text) to authenticated;

commit;
notify pgrst, 'reload schema';
