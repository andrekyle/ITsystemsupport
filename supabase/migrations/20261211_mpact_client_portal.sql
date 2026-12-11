begin;

-- Auth sign-up records its tenant here before a portal membership is created.
alter table public.account_tenants drop constraint if exists account_tenants_tenant_id_check;
alter table public.account_tenants add constraint account_tenants_tenant_id_check
  check (tenant_id in ('investec', 'discovery', 'mpact'));

-- The Eruditio provider administrator manages Mpact publications separately
-- from the existing Investec and Discovery client records.
create or replace function public.can_manage_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and public.is_admin()
    and (target_tenant = public.current_tenant()
      or (public.current_tenant() = 'investec' and target_tenant = 'mpact'));
$$;
revoke all on function public.can_manage_client_portal(text) from public;
grant execute on function public.can_manage_client_portal(text) to authenticated;

create or replace function public.can_preview_client_portal(target_tenant text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_manage_client_portal(target_tenant)
    or (not public.is_client_portal() and target_tenant = public.current_tenant()
      and exists (
        select 1 from auth.users u
        join public.app_state a on a.user_id = u.id and a.tenant_id = target_tenant
          and a.key = 'itss.profiles'
        where u.id = auth.uid()
          and u.raw_app_meta_data->>'provider_role' = 'Admin'
          and u.raw_app_meta_data->>'tenant_id' = target_tenant
          and exists (select 1 from jsonb_array_elements(a.value::jsonb) p
            where p->>'role' = 'Admin' and p->>'cloudUserId' = u.id::text)
      ));
$$;

drop policy if exists "managed client accounts read" on public.client_portal_accounts;
create policy "managed client accounts read" on public.client_portal_accounts
for select to authenticated using (public.can_manage_client_portal(tenant_id));
drop policy if exists "managed client accounts update" on public.client_portal_accounts;
create policy "managed client accounts update" on public.client_portal_accounts
for update to authenticated using (public.can_manage_client_portal(tenant_id))
with check (public.can_manage_client_portal(tenant_id));

drop policy if exists "managed client cohort" on public.client_portal_learners;
create policy "managed client cohort" on public.client_portal_learners
for all to authenticated using (public.can_manage_client_portal(tenant_id))
with check (public.can_manage_client_portal(tenant_id));
drop policy if exists "managed client documents" on public.client_portal_documents;
create policy "managed client documents" on public.client_portal_documents
for all to authenticated using (public.can_manage_client_portal(tenant_id))
with check (public.can_manage_client_portal(tenant_id));

drop policy if exists "managed client evidence" on storage.objects;
create policy "managed client evidence" on storage.objects
for all to authenticated using (
  bucket_id = 'client-evidence'
  and public.can_manage_client_portal((storage.foldername(name))[1])
) with check (
  bucket_id = 'client-evidence'
  and public.can_manage_client_portal((storage.foldername(name))[1])
);

drop policy if exists "client evidence preview scope" on storage.objects;
create policy "client evidence preview scope" on storage.objects
as restrictive for select to authenticated using (
  bucket_id <> 'client-evidence'
  or public.can_manage_client_portal((storage.foldername(name))[1])
  or exists (select 1 from public.client_portal_documents d
    where d.storage_path = name and d.published
      and public.client_portal_access(d.tenant_id))
);

commit;
notify pgrst, 'reload schema';
