begin;

-- Provider Admins may read the published client view without becoming clients
-- or receiving the single Super User's database privileges. The role grant is
-- server-managed app_metadata, never editable user_metadata or local storage.
create or replace function public.can_preview_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and target_tenant = public.current_tenant()
    and (public.is_admin() or exists (
      select 1 from auth.users u
      join public.app_state a on a.user_id = u.id and a.tenant_id = target_tenant
        and a.key = 'itss.profiles'
      where u.id = auth.uid()
        and u.raw_app_meta_data->>'provider_role' = 'Admin'
        and u.raw_app_meta_data->>'tenant_id' = target_tenant
        and exists (
          select 1 from jsonb_array_elements(a.value::jsonb) p
          where p->>'role' = 'Admin' and p->>'cloudUserId' = u.id::text
        )
    ));
$$;
revoke all on function public.can_preview_client_portal(text) from public;
grant execute on function public.can_preview_client_portal(text) to authenticated;

create or replace function public.client_portal_access(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_preview_client_portal(target_tenant) or exists (
    select 1 from public.client_portal_accounts
    where user_id = auth.uid() and enabled and tenant_id = target_tenant
  );
$$;
revoke all on function public.client_portal_access(text) from public;
grant execute on function public.client_portal_access(text) to authenticated;

-- Broad legacy storage policies must not expose unpublished client evidence.
drop policy if exists "client evidence preview scope" on storage.objects;
create policy "client evidence preview scope" on storage.objects
as restrictive for select to authenticated using (
  bucket_id <> 'client-evidence'
  or (not public.is_client_portal() and public.is_admin()
    and (storage.foldername(name))[1] = public.current_tenant())
  or exists (
    select 1 from public.client_portal_documents d
    where d.storage_path = name and d.published
      and public.client_portal_access(d.tenant_id)
  )
);

commit;
