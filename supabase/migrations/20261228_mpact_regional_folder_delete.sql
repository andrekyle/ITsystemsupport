begin;

grant delete on public.mpact_regional_folders to authenticated;
create policy "mpact regional folders delete" on public.mpact_regional_folders
for delete to authenticated using (public.can_manage_mpact_documents());

commit;
