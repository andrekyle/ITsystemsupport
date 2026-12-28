begin;

-- A location can only be removed once its contents have been moved elsewhere.
create or replace function public.remove_mpact_regional_location(location_id text)
returns void language plpgsql security invoker set search_path = '' as $$
declare target public.mpact_regional_folders;
begin
  if not coalesce(public.can_manage_mpact_documents(), false) then
    raise exception 'Document management access is required.';
  end if;
  lock table public.mpact_regional_folders in share row exclusive mode;
  lock table public.client_portal_documents in share row exclusive mode;
  select * into target from public.mpact_regional_folders where id=location_id;
  if not found then raise exception 'This location no longer exists. Refresh and retry.'; end if;
  if target.kind is distinct from 'region' then raise exception 'Choose a regional location.'; end if;
  if exists (select 1 from public.mpact_regional_folders where parent=location_id)
    or exists (select 1 from public.client_portal_documents where tenant_id='mpact'
      and starts_with(storage_path, 'mpact/regional/' || location_id || '/')) then
    raise exception 'Move the learners, folders and files to another location before removing this location.';
  end if;
  delete from public.mpact_regional_folders where id=location_id;
  if not found then raise exception 'The location could not be removed. Refresh and retry.'; end if;
end;
$$;
revoke all on function public.remove_mpact_regional_location(text) from public, anon;
grant execute on function public.remove_mpact_regional_location(text) to authenticated;
notify pgrst, 'reload schema';
commit;
