begin;

-- Only provider administrators can delegate uploads; clients cannot grant themselves access.
alter table public.client_portal_accounts add column if not exists can_upload_documents boolean not null default false;
grant update (can_upload_documents) on public.client_portal_accounts to authenticated;

create or replace function public.can_manage_mpact_documents()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_manage_client_portal('mpact') or exists (
    select 1 from public.client_portal_accounts
    where user_id = auth.uid() and tenant_id = 'mpact' and enabled and can_upload_documents
  );
$$;
revoke all on function public.can_manage_mpact_documents() from public;
grant execute on function public.can_manage_mpact_documents() to authenticated;

drop policy if exists "mpact regional document administration" on public.client_portal_documents;
create policy "mpact regional document administration" on public.client_portal_documents
for all to authenticated
using (tenant_id = 'mpact' and storage_path like 'mpact/regional/%' and public.can_manage_mpact_documents())
with check (tenant_id = 'mpact' and storage_path like 'mpact/regional/%' and public.can_manage_mpact_documents());

drop policy if exists "mpact regional file administration" on storage.objects;
create policy "mpact regional file administration" on storage.objects
for all to authenticated
using (bucket_id = 'client-evidence' and name like 'mpact/regional/%' and public.can_manage_mpact_documents())
with check (bucket_id = 'client-evidence' and name like 'mpact/regional/%' and public.can_manage_mpact_documents());

-- Keep the existing client restrictions, with a narrow exception for delegated
-- MPACT administrators inside the regional document namespace only.
alter policy "client cannot insert files" on storage.objects
with check (not public.is_client_portal() or (bucket_id = 'client-evidence' and name like 'mpact/regional/%' and public.can_manage_mpact_documents()));
alter policy "client cannot update files" on storage.objects
using (not public.is_client_portal() or (bucket_id = 'client-evidence' and name like 'mpact/regional/%' and public.can_manage_mpact_documents()))
with check (not public.is_client_portal() or (bucket_id = 'client-evidence' and name like 'mpact/regional/%' and public.can_manage_mpact_documents()));
alter policy "client cannot delete files" on storage.objects
using (not public.is_client_portal() or (bucket_id = 'client-evidence' and name like 'mpact/regional/%' and public.can_manage_mpact_documents()));

alter policy "client files limited to published evidence" on storage.objects
using (not public.is_client_portal() or (bucket_id = 'client-evidence' and (
  (name like 'mpact/regional/%' and public.can_manage_mpact_documents())
  or exists (select 1 from public.client_portal_documents d where d.storage_path = name and d.published and public.client_portal_access(d.tenant_id))
)));
alter policy "client evidence preview scope" on storage.objects
using (bucket_id <> 'client-evidence'
  or public.can_manage_client_portal((storage.foldername(name))[1])
  or (name like 'mpact/regional/%' and public.can_manage_mpact_documents())
  or exists (select 1 from public.client_portal_documents d where d.storage_path = name and d.published and public.client_portal_access(d.tenant_id))
);
commit;
notify pgrst, 'reload schema';
