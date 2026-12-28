begin;

-- Storage copies are prepared through the Storage API before this transaction.
-- Folder IDs stay stable, so moving a whole learner never relocates its files.
create or replace function public.move_mpact_regional_items(
  destination_id text, folder_ids text[], file_moves jsonb
) returns void language plpgsql security invoker set search_path = public as $$
declare
  destination public.mpact_regional_folders;
  root public.mpact_regional_folders;
  item jsonb;
  affected integer;
begin
  if not coalesce(public.can_manage_mpact_documents(), false) then
    raise exception 'You do not have permission to move regional documents.';
  end if;
  -- Serialize hierarchy edits, including concurrent creates and other moves.
  lock table public.mpact_regional_folders in share row exclusive mode;
  select * into destination from public.mpact_regional_folders where id = destination_id;
  if not found then raise exception 'The destination no longer exists. Refresh and retry.'; end if;
  if jsonb_typeof(file_moves) is distinct from 'array' or folder_ids is null then
    raise exception 'Invalid move request.';
  end if;
  if exists (select 1 from unnest(folder_ids) selected(id) where not exists (
    select 1 from public.mpact_regional_folders f where f.id = selected.id
  )) then raise exception 'A selected folder no longer exists. Refresh and retry.'; end if;
  if exists (
    with recursive descendants(id) as (
      select f.id from public.mpact_regional_folders f where f.id = any(folder_ids)
      union
      select f.id from public.mpact_regional_folders f join descendants d on f.parent = d.id
    ) select 1 from descendants where id = destination_id
  ) then raise exception 'A folder cannot be moved into itself or its contents.'; end if;
  -- Reject overlapping roots, rather than silently moving a child twice.
  if exists (
    with recursive descendants(id) as (
      select f.id from public.mpact_regional_folders f where f.parent = any(folder_ids)
      union
      select f.id from public.mpact_regional_folders f join descendants d on f.parent = d.id
    ) select 1 from descendants where id = any(folder_ids)
  ) then raise exception 'Select the parent folder only; its contents move with it.'; end if;

  for root in select * from public.mpact_regional_folders where id = any(folder_ids) loop
    if exists (select 1 from public.mpact_regional_folders f where f.parent = destination_id
      and lower(f.name) = lower(root.name) and f.id <> root.id) then
      raise exception 'A folder named "%" already exists at the destination.', root.name;
    end if;
    with recursive moved(id, new_path) as (
      select root.id, destination.path || '/' || root.name
      union all
      select f.id, m.new_path || '/' || f.name from public.mpact_regional_folders f join moved m on f.parent = m.id
    ) update public.mpact_regional_folders f set
      parent = case when f.id = root.id then destination_id else f.parent end,
      path = m.new_path from moved m where f.id = m.id;
  end loop;

  for item in select value from jsonb_array_elements(file_moves) loop
    if split_part(item->>'from_path', '/', 1) <> 'mpact'
      or split_part(item->>'from_path', '/', 2) <> 'regional'
      or left(item->>'to_path', length('mpact/regional/' || destination_id || '/'))
        is distinct from 'mpact/regional/' || destination_id || '/'
      or item->>'from_path' is not distinct from item->>'to_path' then
      raise exception 'Invalid regional document path.';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'client-evidence' and name = item->>'to_path') then
      raise exception 'The document copy is missing. Retry the move.';
    end if;
    update public.client_portal_documents set storage_path = item->>'to_path', title = destination.name || ' - ' || filename
      where id = (item->>'id')::uuid and tenant_id = 'mpact' and storage_path = item->>'from_path';
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'A document changed. Refresh and retry the move.'; end if;
  end loop;
end;
$$;
revoke all on function public.move_mpact_regional_items(text, text[], jsonb) from public, anon;
grant execute on function public.move_mpact_regional_items(text, text[], jsonb) to authenticated;

commit;
