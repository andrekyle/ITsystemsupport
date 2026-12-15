begin;

-- The curriculum RPC also needs this column on databases that missed the
-- earlier dashboard progress migration. Existing learner references still
-- match directly; aliases can be populated by publishing the cohort again.
alter table public.client_portal_learners
  add column if not exists progress_refs text[] not null default '{}';

commit;
notify pgrst, 'reload schema';
