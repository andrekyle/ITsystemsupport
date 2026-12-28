begin;
alter table public.client_portal_documents
  add column if not exists register_date date;
comment on column public.client_portal_documents.register_date is 'Attendance date shown for a published register; separate from its upload date.';
-- Existing document administration policies continue to control updates.
notify pgrst, 'reload schema';
commit;
