-- Assigned delivery staff need the names of the colleagues working with the
-- same learners (for the Programme Delivery Tracker). Keep unrelated staff
-- private by requiring both a shared course and a shared learner assignment.
create or replace function public.can_access_delivery_staff(profile_id text, owner_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare all_assignments jsonb; mine jsonb; theirs jsonb;
begin
  select s.value::jsonb into all_assignments
  from public.shared_state s
  where s.tenant_id = public.current_tenant()
    and s.key = 'itss.staff-assignments.shared';

  mine := coalesce(all_assignments -> auth.uid()::text, '{}'::jsonb);
  theirs := coalesce(
    all_assignments -> profile_id,
    all_assignments -> owner_id,
    '{}'::jsonb
  );

  return exists (
    select 1
    from jsonb_array_elements_text(coalesce(mine->'courseIds', '[]'::jsonb)) mine_course(id)
    join jsonb_array_elements_text(coalesce(theirs->'courseIds', '[]'::jsonb)) their_course(id)
      using (id)
  ) and exists (
    select 1
    from jsonb_array_elements_text(coalesce(mine->'learnerIds', '[]'::jsonb)) mine_learner(id)
    join jsonb_array_elements_text(coalesce(theirs->'learnerIds', '[]'::jsonb)) their_learner(id)
      using (id)
  );
exception when others then return false;
end;
$$;

create or replace function public.visible_profiles()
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
        or (person->>'role' = 'Learner' and public.can_access_assigned_learner(
          person->>'id', coalesce(person->>'cloudUserId', state.user_id::text)))
        or (person->>'role' in ('Facilitator', 'Assessor', 'Moderator', 'Admin', 'Super User')
          and public.can_access_delivery_staff(
            person->>'id', coalesce(person->>'cloudUserId', state.user_id::text)))
      then
        user_id := state.user_id;
        value := jsonb_build_array(case when administrator then person else person - 'passwordHash' end)::text;
        return next;
      end if;
    end loop;
  end loop;
end;
$$;

revoke all on function public.can_access_delivery_staff(text, text) from public, anon;
grant execute on function public.can_access_delivery_staff(text, text) to authenticated;
