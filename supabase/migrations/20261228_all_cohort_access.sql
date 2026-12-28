begin;

-- allCohorts lives in admin-protected shared assignments, not editable profiles.
-- Qualification assignment and learner enrolment remain mandatory.
create or replace function public.can_access_assigned_learner(profile_id text, owner_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare mine jsonb; learner_auth uuid;
begin
  if public.is_admin() then return true; end if;
  select p->>'cloudUserId' into owner_id from public.app_state s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) p
  where s.tenant_id=public.current_tenant() and s.key='itss.profiles' and p->>'id'=profile_id limit 1;
  learner_auth := case when owner_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then owner_id::uuid else null end;
  select s.value::jsonb -> auth.uid()::text into mine from public.shared_state s
  where s.tenant_id=public.current_tenant() and s.key='itss.staff-assignments.shared';
  return exists (
    select 1 from jsonb_each(coalesce(mine->'courseAssignments','{}'::jsonb)) course
    where (mine->'allCohorts' = 'true'::jsonb or exists (
      select 1 from jsonb_array_elements_text(coalesce(course.value->'learnerIds','[]'::jsonb)) assigned(id)
      where assigned.id in (profile_id, owner_id)
    )) and public.chat_course_learner_enrolled(profile_id, learner_auth, course.key)
  );
exception when others then return false;
end;
$$;

create or replace function public.can_access_delivery_staff(profile_id text, owner_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare mine jsonb; theirs jsonb;
begin
  if public.is_admin() then return true; end if;
  select s.value::jsonb -> auth.uid()::text,
    coalesce(s.value::jsonb->owner_id, s.value::jsonb->profile_id, '{}'::jsonb)
    into mine, theirs from public.shared_state s
  where s.tenant_id=public.current_tenant() and s.key='itss.staff-assignments.shared';
  return exists (
    select 1 from jsonb_each(coalesce(mine->'courseAssignments','{}'::jsonb)) a
    join jsonb_each(coalesce(theirs->'courseAssignments','{}'::jsonb)) b using (key)
    where mine->'allCohorts' = 'true'::jsonb or theirs->'allCohorts' = 'true'::jsonb or exists (
      select 1 from jsonb_array_elements_text(coalesce(a.value->'learnerIds','[]'::jsonb)) x(id)
      join jsonb_array_elements_text(coalesce(b.value->'learnerIds','[]'::jsonb)) y(id) using (id)
    )
  );
exception when others then return false;
end;
$$;

create or replace function public.chat_staff_course_assignment(p_profile_id text, p_auth_user_id uuid, p_course_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when s.assignment->'courseAssignments' ? public.chat_course_key(p_course_id)
    then (s.assignment->'courseAssignments'->public.chat_course_key(p_course_id)) ||
      jsonb_build_object('allCohorts', coalesce(s.assignment->'allCohorts' = 'true'::jsonb,false))
    else '{}'::jsonb end
  from (select public.chat_staff_assignment(p_profile_id,p_auth_user_id) assignment) s;
$$;

create or replace function public.chat_staff_assigned_to_learner(
  p_staff_profile_id text, p_staff_auth_user_id uuid,
  p_learner_profile_id text, p_learner_auth_user_id uuid, p_course_id text
) returns boolean language sql stable security definer set search_path = '' as $$
  select public.chat_course_user_member(p_staff_profile_id,p_staff_auth_user_id,p_course_id)
    and public.chat_course_learner_enrolled(p_learner_profile_id,p_learner_auth_user_id,p_course_id)
    and (s.assignment->'allCohorts' = 'true'::jsonb or exists (
      select 1 from jsonb_array_elements_text(coalesce(s.assignment->'learnerIds','[]'::jsonb)) assigned(id)
      where assigned.id in (p_learner_profile_id,p_learner_auth_user_id::text)
    ))
  from (select public.chat_staff_course_assignment(p_staff_profile_id,p_staff_auth_user_id,p_course_id) assignment) s;
$$;

create or replace function public.chat_pair_allowed(
  p_a_profile_id text, p_a_auth_user_id uuid, p_b_profile_id text, p_b_auth_user_id uuid,
  p_course_id text, p_cohort_id text
) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare a_context record; b_context record; a_assignment jsonb; b_assignment jsonb;
begin
  if public.is_admin() then return true; end if;
  if not public.chat_course_user_member(p_a_profile_id,p_a_auth_user_id,p_course_id)
    or not public.chat_course_user_member(p_b_profile_id,p_b_auth_user_id,p_course_id) then return false; end if;
  select * into a_context from public.chat_profile_context(p_a_profile_id,p_a_auth_user_id);
  select * into b_context from public.chat_profile_context(p_b_profile_id,p_b_auth_user_id);
  if a_context.role is null or b_context.role is null then return false; end if;
  if a_context.role='Learner' and b_context.role='Learner' then
    return a_context.cohort_id=b_context.cohort_id and a_context.cohort_id=p_cohort_id;
  elsif a_context.role='Learner' then
    return public.chat_staff_assigned_to_learner(p_b_profile_id,p_b_auth_user_id,p_a_profile_id,p_a_auth_user_id,p_course_id);
  elsif b_context.role='Learner' then
    return public.chat_staff_assigned_to_learner(p_a_profile_id,p_a_auth_user_id,p_b_profile_id,p_b_auth_user_id,p_course_id);
  end if;
  a_assignment := public.chat_staff_course_assignment(p_a_profile_id,p_a_auth_user_id,p_course_id);
  b_assignment := public.chat_staff_course_assignment(p_b_profile_id,p_b_auth_user_id,p_course_id);
  return a_assignment->'allCohorts' = 'true'::jsonb or b_assignment->'allCohorts' = 'true'::jsonb or exists (
    select 1 from jsonb_array_elements_text(coalesce(a_assignment->'learnerIds','[]'::jsonb)) a(id)
    join jsonb_array_elements_text(coalesce(b_assignment->'learnerIds','[]'::jsonb)) b(id) using (id)
  );
end;
$$;

-- Legacy leaderboard reads the flat learnerIds list. Resolve it dynamically
-- so new cohorts are included without saving a frozen copy of today's roster.
create or replace function public.current_staff_assignment()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare assignment jsonb; ids jsonb;
begin
  select s.value::jsonb->auth.uid()::text into assignment from public.shared_state s
  where s.tenant_id=public.current_tenant() and s.key='itss.staff-assignments.shared';
  assignment := coalesce(assignment,'{}'::jsonb);
  if assignment->'allCohorts' = 'true'::jsonb then
    select coalesce(jsonb_agg(distinct person->>'id'),'[]'::jsonb) into ids
    from public.app_state s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb)='array' then s.value::jsonb else '[]'::jsonb end) person
    where s.tenant_id=public.current_tenant() and s.key='itss.profiles' and person->>'role'='Learner'
      and person->>'id' is not null and public.can_access_assigned_learner(person->>'id',person->>'cloudUserId');
    assignment := assignment || jsonb_build_object('learnerIds',ids);
  end if;
  return assignment;
exception when others then return '{}'::jsonb;
end;
$$;

-- Replacing these functions preserves their existing restricted execution grants.
notify pgrst, 'reload schema';
commit;
