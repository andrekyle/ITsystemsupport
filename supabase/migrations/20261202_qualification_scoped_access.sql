-- Keep learner discovery, chat writes, and chat reads inside a qualification.
begin;

create or replace function public.chat_course_key(p_course_id text)
returns text
language sql immutable
set search_path = ''
as $$
  select case when p_course_id = 'itssinvestec2026' then 'itss' else p_course_id end;
$$;

create or replace function public.chat_course_learner_enrolled(
  p_profile_id text,
  p_auth_user_id uuid,
  p_course_id text
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shared_state course_state
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(course_state.value::jsonb -> 'learnerIds') = 'array'
        then course_state.value::jsonb -> 'learnerIds' else '[]'::jsonb end
    ) enrolled(id)
    where course_state.tenant_id = public.current_tenant()
      and course_state.key = 'itss.course.' || public.chat_course_key(p_course_id) || '.shared'
      and enrolled.id in (p_profile_id, p_auth_user_id::text)
  );
$$;

create or replace function public.chat_profile_context(p_profile_id text, p_auth_user_id uuid)
returns table(profile_id text, role text, cohort_id text)
language sql stable security definer
set search_path = ''
as $$
  select p ->> 'id', p ->> 'role', coalesce(nullif(btrim(p ->> 'cohortId'), ''), 'default')
  from public.app_state s
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end
  ) p
  where s.tenant_id = public.current_tenant()
    and s.key = 'itss.profiles'
    and (p ->> 'id' = p_profile_id or p ->> 'cloudUserId' = p_auth_user_id::text)
  order by (p ->> 'cloudUserId' = p_auth_user_id::text) desc
  limit 1;
$$;

create or replace function public.can_access_delivery_staff(profile_id text, owner_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare assignments jsonb; mine jsonb; theirs jsonb;
begin
  if public.is_admin() then return true; end if;
  select coalesce(s.value::jsonb -> (auth.uid()::text), '{}'::jsonb) into mine
  from public.shared_state s
  where s.tenant_id = public.current_tenant() and s.key = 'itss.staff-assignments.shared';
  select coalesce(s.value::jsonb -> profile_id, s.value::jsonb -> owner_id, '{}'::jsonb) into theirs
  from public.shared_state s
  where s.tenant_id = public.current_tenant() and s.key = 'itss.staff-assignments.shared';
  assignments := coalesce(mine -> 'courseAssignments', '{}'::jsonb);
  return exists (
    select 1
    from jsonb_each(assignments) my_course
    join jsonb_each(coalesce(theirs -> 'courseAssignments', '{}'::jsonb)) their_course using (key)
    where exists (
      select 1 from jsonb_array_elements_text(coalesce(my_course.value -> 'learnerIds', '[]'::jsonb)) a(id)
      join jsonb_array_elements_text(coalesce(their_course.value -> 'learnerIds', '[]'::jsonb)) b(id) using (id)
    )
  );
exception when others then return false;
end;
$$;

create or replace function public.can_access_assigned_learner(profile_id text, owner_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare assignments jsonb; mine jsonb; learner_auth uuid;
begin
  if public.is_admin() then return true; end if;
  select p ->> 'cloudUserId' into owner_id
  from public.app_state s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) p
  where s.tenant_id = public.current_tenant() and s.key = 'itss.profiles' and p ->> 'id' = profile_id
  limit 1;
  learner_auth := case when owner_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then owner_id::uuid else null end;
  select coalesce(s.value::jsonb -> (auth.uid()::text), '{}'::jsonb) into mine
  from public.shared_state s where s.tenant_id = public.current_tenant() and s.key = 'itss.staff-assignments.shared';
  return exists (
    select 1 from jsonb_each(coalesce(mine -> 'courseAssignments', '{}'::jsonb)) course
    where exists (
      select 1 from jsonb_array_elements_text(coalesce(course.value -> 'learnerIds', '[]'::jsonb)) assigned(id)
      where assigned.id in (profile_id, owner_id)
    ) and public.chat_course_learner_enrolled(profile_id, learner_auth, course.key)
  );
exception when others then return false;
end;
$$;

create or replace function public.chat_staff_assignment(p_profile_id text, p_auth_user_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    s.value::jsonb -> p_auth_user_id::text,
    s.value::jsonb -> p_profile_id,
    '{}'::jsonb
  )
  from public.shared_state s
  where s.tenant_id = public.current_tenant()
    and s.key = 'itss.staff-assignments.shared'
  limit 1;
$$;

create or replace function public.chat_staff_course_assignment(p_profile_id text, p_auth_user_id uuid, p_course_id text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case
    when s.assignment -> 'courseAssignments' ? public.chat_course_key(p_course_id)
      then s.assignment -> 'courseAssignments' -> public.chat_course_key(p_course_id)
    else '{}'::jsonb
  end
  from (select public.chat_staff_assignment(p_profile_id, p_auth_user_id) assignment) s;
$$;

create or replace function public.chat_course_user_member(p_profile_id text, p_auth_user_id uuid, p_course_id text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare person_role text; assignment jsonb;
begin
  if public.is_admin() then return true; end if;
  select context.role into person_role from public.chat_profile_context(p_profile_id, p_auth_user_id) context;
  if person_role = 'Learner' then
    return public.chat_course_learner_enrolled(p_profile_id, p_auth_user_id, p_course_id);
  end if;
  if person_role not in ('Facilitator', 'Assessor', 'Moderator', 'Admin', 'Super User') then return false; end if;
  assignment := public.chat_staff_course_assignment(p_profile_id, p_auth_user_id, p_course_id);
  return assignment <> '{}'::jsonb;
end;
$$;

create or replace function public.chat_staff_assigned_to_learner(
  p_staff_profile_id text,
  p_staff_auth_user_id uuid,
  p_learner_profile_id text,
  p_learner_auth_user_id uuid,
  p_course_id text
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.chat_course_user_member(p_staff_profile_id, p_staff_auth_user_id, p_course_id)
    and exists (
      select 1
      from jsonb_array_elements_text(coalesce(
        public.chat_staff_course_assignment(p_staff_profile_id, p_staff_auth_user_id, p_course_id) -> 'learnerIds', '[]'::jsonb
      )) assigned(id)
      where assigned.id in (p_learner_profile_id, p_learner_auth_user_id::text)
    );
$$;

create or replace function public.chat_pair_allowed(
  p_a_profile_id text,
  p_a_auth_user_id uuid,
  p_b_profile_id text,
  p_b_auth_user_id uuid,
  p_course_id text,
  p_cohort_id text
)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare a_context record; b_context record;
begin
  if public.is_admin() then return true; end if;
  if not public.chat_course_user_member(p_a_profile_id, p_a_auth_user_id, p_course_id)
    or not public.chat_course_user_member(p_b_profile_id, p_b_auth_user_id, p_course_id) then
    return false;
  end if;
  select * into a_context from public.chat_profile_context(p_a_profile_id, p_a_auth_user_id);
  select * into b_context from public.chat_profile_context(p_b_profile_id, p_b_auth_user_id);
  if a_context.role is null or b_context.role is null then return false; end if;

  if a_context.role = 'Learner' and b_context.role = 'Learner' then
    return a_context.cohort_id = b_context.cohort_id and a_context.cohort_id = p_cohort_id;
  elsif a_context.role = 'Learner' then
    return public.chat_staff_assigned_to_learner(p_b_profile_id, p_b_auth_user_id, p_a_profile_id, p_a_auth_user_id, p_course_id);
  elsif b_context.role = 'Learner' then
    return public.chat_staff_assigned_to_learner(p_a_profile_id, p_a_auth_user_id, p_b_profile_id, p_b_auth_user_id, p_course_id);
  end if;

  return exists (
    select 1
    from jsonb_array_elements_text(coalesce(public.chat_staff_course_assignment(p_a_profile_id, p_a_auth_user_id, p_course_id) -> 'learnerIds', '[]'::jsonb)) a(id)
    join jsonb_array_elements_text(coalesce(public.chat_staff_course_assignment(p_b_profile_id, p_b_auth_user_id, p_course_id) -> 'learnerIds', '[]'::jsonb)) b(id)
      on a.id = b.id
  );
end;
$$;

drop policy if exists "restrict learner chat to same cohort" on public.chat_messages;
drop function if exists public.can_send_classmate_chat(text, uuid, text, text);
drop function if exists public.chat_peers();
create function public.chat_peers(requested_course_id text)
returns table(profile_id text, auth_user_id uuid, display_name text, cohort_id text, avatar text)
language sql stable security definer
set search_path = ''
as $$
  with caller as (
    select context.profile_id, context.cohort_id
    from public.current_learner_chat_profile() current_profile
    cross join lateral public.chat_profile_context(current_profile.profile_id, auth.uid()) context
    where public.chat_course_learner_enrolled(current_profile.profile_id, auth.uid(), requested_course_id)
  ), peer_rows as (
    select p ->> 'id' as profile_id,
      case when p ->> 'cloudUserId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (p ->> 'cloudUserId')::uuid else null end as auth_user_id,
      p ->> 'name' as display_name,
      coalesce(nullif(btrim(p ->> 'cohortId'), ''), 'default') as cohort_id,
      p ->> 'avatar' as avatar,
      p ->> 'role' as role,
      (p ->> 'cloudUserId' = s.user_id::text) as canonical_copy
    from public.app_state s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) p
    where s.tenant_id = public.current_tenant() and s.key = 'itss.profiles'
  ), classmates as (
    select distinct on (peer.profile_id) peer.profile_id, peer.auth_user_id, peer.display_name, peer.cohort_id, peer.avatar
    from peer_rows peer cross join caller
    where peer.role = 'Learner' and peer.profile_id is not null and peer.auth_user_id is not null
      and nullif(btrim(peer.display_name), '') is not null
      and peer.profile_id <> caller.profile_id and peer.cohort_id = caller.cohort_id
      and public.chat_course_learner_enrolled(peer.profile_id, peer.auth_user_id, requested_course_id)
    order by peer.profile_id, peer.canonical_copy desc nulls last
  )
  select classmates.profile_id, classmates.auth_user_id, classmates.display_name, classmates.cohort_id, classmates.avatar
  from classmates order by lower(classmates.display_name), classmates.profile_id;
$$;

create or replace function public.can_send_classmate_chat(
  sender_profile text,
  recipient_user uuid,
  recipient_profile text,
  message_cohort text,
  message_course text
)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return false; end if;
  if public.is_admin() then return true; end if;
  return public.chat_pair_allowed(
    sender_profile, auth.uid(), recipient_profile, recipient_user, message_course, message_cohort
  ) and exists (
    select 1 from public.app_state s
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value::jsonb) = 'array' then s.value::jsonb else '[]'::jsonb end) p
    where s.tenant_id = public.current_tenant() and s.key = 'itss.profiles'
      and p ->> 'id' = sender_profile and p ->> 'cloudUserId' = auth.uid()::text
  );
end;
$$;

revoke all on function public.chat_course_key(text) from public, anon;
revoke all on function public.chat_course_learner_enrolled(text, uuid, text) from public, anon;
revoke all on function public.chat_profile_context(text, uuid) from public, anon;
revoke all on function public.chat_staff_assignment(text, uuid) from public, anon;
revoke all on function public.chat_staff_course_assignment(text, uuid, text) from public, anon;
revoke all on function public.chat_course_user_member(text, uuid, text) from public, anon;
revoke all on function public.chat_staff_assigned_to_learner(text, uuid, text, uuid, text) from public, anon;
revoke all on function public.chat_pair_allowed(text, uuid, text, uuid, text, text) from public, anon;
revoke all on function public.chat_peers(text) from public, anon;
revoke all on function public.can_send_classmate_chat(text, uuid, text, text, text) from public, anon;
grant execute on function public.chat_peers(text) to authenticated;
grant execute on function public.can_send_classmate_chat(text, uuid, text, text, text) to authenticated;
grant execute on function public.chat_pair_allowed(text, uuid, text, uuid, text, text) to authenticated;

-- Keep the existing profile directory RPC usable while filtering learner rows
-- to active qualification enrolment. Staff access uses qualification-specific
-- staff assignments whenever those exist.
drop function if exists public.visible_profiles();
create function public.visible_profiles(requested_course_id text default 'itss')
returns table(user_id uuid, value text)
language plpgsql stable security definer set search_path = '' as $$
declare state record; person jsonb; people jsonb; administrator boolean;
begin
  administrator := public.is_admin();
  for state in select s.user_id, s.value from public.app_state s
    where s.tenant_id = public.current_tenant() and s.key = 'itss.profiles'
  loop
    begin people := state.value::jsonb;
    exception when others then continue;
    end;
    if jsonb_typeof(people) <> 'array' then continue; end if;
    for person in select * from jsonb_array_elements(people)
    loop
      if administrator
        or person->>'cloudUserId' = auth.uid()::text
        or (state.user_id = auth.uid() and lower(person->'enrolment'->>'email') = lower(auth.jwt()->>'email'))
        or (person->>'role' = 'Learner' and public.chat_course_learner_enrolled(person->>'id',
          case when person->>'cloudUserId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (person->>'cloudUserId')::uuid else null end,
          requested_course_id))
        or (person->>'role' in ('Facilitator', 'Assessor', 'Moderator', 'Admin', 'Super User')
          and public.can_access_delivery_staff(person->>'id', coalesce(person->>'cloudUserId', state.user_id::text)))
      then
        user_id := state.user_id;
        value := jsonb_build_array(case when administrator then person else person - 'passwordHash' end)::text;
        return next;
      end if;
    end loop;
  end loop;
end;
$$;
revoke all on function public.visible_profiles(text) from public, anon;
grant execute on function public.visible_profiles(text) to authenticated;

drop policy if exists "restrict learner chat to same cohort" on public.chat_messages;
create policy "restrict learner chat to same cohort"
  on public.chat_messages as restrictive for insert to authenticated
  with check (public.can_send_classmate_chat(sender_profile_id, recipient_user_id, recipient_profile_id, cohort_id, course_id));

drop policy if exists "restrict chat reads to qualification members" on public.chat_messages;
create policy "restrict chat reads to qualification members"
  on public.chat_messages as restrictive for select to authenticated
  using (
    public.is_admin() or (
      public.chat_pair_allowed(sender_profile_id, sender_user_id, recipient_profile_id, recipient_user_id, course_id, cohort_id)
      and auth.uid() in (sender_user_id, recipient_user_id)
    )
  );

drop policy if exists "restrict chat updates to qualification members" on public.chat_messages;
create policy "restrict chat updates to qualification members"
  on public.chat_messages as restrictive for update to authenticated
  using (
    public.is_admin() or (
      public.chat_pair_allowed(sender_profile_id, sender_user_id, recipient_profile_id, recipient_user_id, course_id, cohort_id)
      and auth.uid() in (sender_user_id, recipient_user_id)
    )
  )
  with check (
    public.is_admin() or (
      public.chat_pair_allowed(sender_profile_id, sender_user_id, recipient_profile_id, recipient_user_id, course_id, cohort_id)
      and auth.uid() in (sender_user_id, recipient_user_id)
    )
  );

drop policy if exists "restrict chat deletes to qualification members" on public.chat_messages;
create policy "restrict chat deletes to qualification members"
  on public.chat_messages as restrictive for delete to authenticated
  using (
    public.is_admin() or (
      public.chat_pair_allowed(sender_profile_id, sender_user_id, recipient_profile_id, recipient_user_id, course_id, cohort_id)
      and auth.uid() = sender_user_id
    )
  );

commit;
