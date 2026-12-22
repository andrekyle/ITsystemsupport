begin;

-- Auth user metadata is embedded in every access token. Inline pictures can
-- exceed Storage's request-header limit, breaking all private document reads.
create table if not exists public.account_profile_images (
  user_id uuid primary key references auth.users(id) on delete cascade,
  image_data text not null check (image_data like 'data:image/jpeg;base64,%' and length(image_data) <= 1048576),
  updated_at timestamptz not null default now()
);
alter table public.account_profile_images enable row level security;
revoke all on public.account_profile_images from anon;
grant select, insert, update, delete on public.account_profile_images to authenticated;
drop policy if exists "own account picture" on public.account_profile_images;
create policy "own account picture" on public.account_profile_images
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Preserve images written by older deployed clients, but never put them in JWTs.
create or replace function public.move_account_picture_out_of_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare picture text;
begin
  picture := new.raw_user_meta_data->>'client_account_image';
  if picture like 'data:image/jpeg;base64,%' then
    insert into public.account_profile_images(user_id, image_data)
    values (new.id, picture)
    on conflict (user_id) do update set image_data = excluded.image_data, updated_at = now();
  end if;
  if new.raw_user_meta_data ? 'client_account_image' then
    new.raw_user_meta_data := new.raw_user_meta_data - 'client_account_image';
  end if;
  return new;
end;
$$;
revoke all on function public.move_account_picture_out_of_auth() from public, anon, authenticated;
drop trigger if exists account_picture_outside_auth on auth.users;
create trigger account_picture_outside_auth before update of raw_user_meta_data on auth.users
  for each row execute function public.move_account_picture_out_of_auth();

-- Fire the compatibility trigger once for existing pictures, atomically.
update auth.users set raw_user_meta_data = raw_user_meta_data
where raw_user_meta_data ? 'client_account_image';

commit;
notify pgrst, 'reload schema';
