begin;

-- Portal uploads are shared with everyone authorized for that portal.
-- Existing tenant-scoped document and storage read policies still apply.
create or replace function public.share_portal_document()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.published := true;
  return new;
end;
$$;
revoke all on function public.share_portal_document() from public;
drop trigger if exists share_portal_document on public.client_portal_documents;
create trigger share_portal_document
before insert or update on public.client_portal_documents
for each row execute function public.share_portal_document();

alter table public.client_portal_documents alter column published set default true;
update public.client_portal_documents set published = true where not published;

commit;
notify pgrst, 'reload schema';
