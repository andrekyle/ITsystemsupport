begin;

-- Verified provider Admins can open every supported client portal. Keep
-- publication, account management and upload privileges unchanged.
create or replace function public.can_preview_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal()
    and target_tenant in ('investec', 'discovery', 'mpact')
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
