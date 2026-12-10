-- Learner guides and other unit replicas share the form page image bucket.
-- Qualification administrators need to store and clean up their own uploads.
insert into storage.buckets (id, name, public, file_size_limit)
values ('form-pages', 'form-pages', true, 6291456)
on conflict (id) do nothing;

drop policy if exists "admin uploads form pages" on storage.objects;
create policy "admin uploads form pages" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'form-pages' and public.can_manage_qualifications()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "admin deletes form pages" on storage.objects;
create policy "admin deletes form pages" on storage.objects
  for delete to authenticated using (
    bucket_id = 'form-pages' and public.can_manage_qualifications()
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  );

-- Retain access for signed-in browsers displaying stored pages.
drop policy if exists "signed-in reads form pages" on storage.objects;
create policy "signed-in reads form pages" on storage.objects
  for select to authenticated using (bucket_id = 'form-pages');
