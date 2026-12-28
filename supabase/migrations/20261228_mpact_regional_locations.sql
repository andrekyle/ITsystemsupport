begin;

alter table public.mpact_regional_folders
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists province text,
  add column if not exists location_label text;
alter table public.mpact_regional_folders drop constraint if exists mpact_regional_coordinates_valid;
alter table public.mpact_regional_folders add constraint mpact_regional_coordinates_valid check (
  (latitude is null and longitude is null) or
  (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180)
);

-- Create the mapped destination and move the selected items in one transaction.
-- The preflight checks permissions and availability without creating a region.
create or replace function public.move_mpact_regional_items_to_location(
  destination_id text, parent_id text, location jsonb, folder_ids text[], file_moves jsonb,
  check_only boolean default false
) returns void language plpgsql security invoker set search_path = public as $$
declare region_name text; lat double precision; lng double precision; parent_path text;
begin
  if not coalesce(public.can_manage_mpact_documents(),false) then raise exception 'Document management access is required.'; end if;
  if folder_ids is null or jsonb_typeof(file_moves) is distinct from 'array' then raise exception 'Invalid move request.'; end if;
  if jsonb_typeof(location->'lat') is distinct from 'number' or jsonb_typeof(location->'lng') is distinct from 'number'
    or jsonb_typeof(location->'name') is distinct from 'string'
    or jsonb_typeof(location->'label') is distinct from 'string'
    or jsonb_typeof(location->'province') is distinct from 'string' then raise exception 'Choose a valid map location.'; end if;
  region_name := btrim(location->>'name'); lat := (location->>'lat')::double precision; lng := (location->>'lng')::double precision;
  if not (lat between -90 and 90 and lng between -180 and 180) or length(region_name) not between 1 and 200
    or region_name in ('.','..') or region_name ~ '[\\/[:cntrl:]]' or length(location->>'label') > 1000 then
    raise exception 'Choose a valid region name and map location.';
  end if;
  lock table public.mpact_regional_folders in share row exclusive mode;
  select path into parent_path from public.mpact_regional_folders where id=parent_id;
  if not found then raise exception 'The regional group no longer exists. Refresh and retry.'; end if;
  if exists (
    with recursive descendants(id) as (
      select f.id from public.mpact_regional_folders f where f.id=any(folder_ids)
      union select f.id from public.mpact_regional_folders f join descendants d on f.parent=d.id
    ) select 1 from descendants where id=parent_id
  ) then raise exception 'Choose a group outside the folders being moved.'; end if;
  if exists (select 1 from public.mpact_regional_folders where parent=parent_id and lower(name)=lower(region_name) and id<>destination_id) then
    raise exception 'This region already exists in the group. Choose it from saved destinations.';
  end if;
  if exists (select 1 from public.mpact_regional_folders where id=destination_id
    and (parent<>parent_id or name<>region_name or latitude is distinct from lat or longitude is distinct from lng or kind is distinct from 'region')) then
    raise exception 'The destination changed. Refresh and retry.';
  end if;
  if check_only then return; end if;
  insert into public.mpact_regional_folders(id,parent,name,path,kind,latitude,longitude,province,location_label)
    values(destination_id,parent_id,region_name,parent_path || '/' || region_name,'region',lat,lng,location->>'province',location->>'label')
    on conflict(id) do nothing;
  perform public.move_mpact_regional_items(destination_id,folder_ids,file_moves);
end;
$$;
revoke all on function public.move_mpact_regional_items_to_location(text,text,jsonb,text[],jsonb,boolean) from public, anon;
grant execute on function public.move_mpact_regional_items_to_location(text,text,jsonb,text[],jsonb,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
