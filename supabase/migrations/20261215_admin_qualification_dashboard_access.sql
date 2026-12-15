begin;

-- Read-only provider reporting access; do not broaden is_admin(), which also
-- controls Super User account management and writes.
create or replace function public.can_view_qualification_dashboards()
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_client_portal() and (
    public.is_admin() or exists (
      select 1 from auth.users u
      join public.app_state a on a.user_id=u.id
        and a.tenant_id=public.current_tenant() and a.key='itss.profiles'
      where u.id=auth.uid()
        and u.raw_app_meta_data->>'provider_role'='Admin'
        and u.raw_app_meta_data->>'tenant_id'=public.current_tenant()
        and exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(a.value::jsonb)='array' then a.value::jsonb else '[]'::jsonb end) p
          where p->>'role'='Admin' and p->>'cloudUserId'=u.id::text
        )
    )
  );
$$;
revoke all on function public.can_view_qualification_dashboards() from public, anon;
grant execute on function public.can_view_qualification_dashboards() to authenticated;

CREATE OR REPLACE FUNCTION public.cohort_leaderboard()
 RETURNS TABLE(profile_id text, auth_user_id uuid, display_name text, cohort_id text, avatar text, xp integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

declare

  caller_is_learner boolean;

  caller_is_admin boolean;

  staff_assignment jsonb;

begin

  perform 1 from public.current_learner_chat_profile();

  caller_is_learner := found;

  caller_is_admin := public.can_view_qualification_dashboards();


  if not caller_is_admin and not caller_is_learner then

    staff_assignment := public.current_staff_assignment();

    if jsonb_typeof(staff_assignment -> 'learnerIds') is distinct from 'array' then

      raise exception 'An administrator, learner, or assigned staff profile is required to load the leaderboard.';

    end if;

  end if;


  return query

  with profile_rows as (

    select

      jsonb_build_object(

        'id', profile.value ->> 'id',

        'cloudUserId', profile.value ->> 'cloudUserId',

        'name', profile.value ->> 'name',

        'enrolment', jsonb_build_object(

          'idNumber', profile.value #>> '{enrolment,idNumber}',

          'email', profile.value #>> '{enrolment,email}',

          'firstNames', profile.value #>> '{enrolment,firstNames}',

          'surname', profile.value #>> '{enrolment,surname}'

        )

      ) as profile_data,

      profile.value ->> 'id' as id,

      case

        when profile.value ->> 'cloudUserId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'

          then (profile.value ->> 'cloudUserId')::uuid

        when profile.value ->> 'id' = active_learner.profile_id then auth.uid()

        else state.user_id

      end as owner_id,

      profile.value ->> 'name' as name,

      coalesce(nullif(btrim(profile.value ->> 'cohortId'), ''), 'default') as cohort,

      profile.value ->> 'avatar' as photo,

      (profile.value ->> 'cloudUserId' = state.user_id::text) as canonical_copy

    from public.app_state state

    cross join lateral jsonb_array_elements(

      case

        when jsonb_typeof(state.value::jsonb) = 'array' then state.value::jsonb

        else '[]'::jsonb

      end

    ) profile(value)

    left join lateral public.current_learner_chat_profile() active_learner on true

    where state.tenant_id = public.current_tenant()

      and state.key = 'itss.profiles'

      and profile.value ->> 'role' = 'Learner'

      and profile.value ->> 'id' is not null

      and (

        caller_is_admin

        or (

          caller_is_learner

          and (

            profile.value ->> 'cloudUserId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'

            or profile.value ->> 'id' = active_learner.profile_id

          )

          and coalesce(nullif(btrim(profile.value ->> 'cohortId'), ''), 'default') = active_learner.cohort_id

        )

        or (

          not caller_is_learner

          and (

            coalesce(staff_assignment -> 'learnerIds', '[]'::jsonb) ? (profile.value ->> 'id')

            or coalesce(staff_assignment -> 'learnerIds', '[]'::jsonb) ? (profile.value ->> 'cloudUserId')

          )

        )

      )

  ),

  selected_profiles as (

    select distinct on (peer.id)

      peer.profile_data, peer.id, peer.owner_id, peer.name, peer.cohort, peer.photo

    from profile_rows peer

    where nullif(btrim(peer.name), '') is not null

    order by peer.id, peer.canonical_copy desc nulls last

  )

  select

    peer.id,

    peer.owner_id,

    peer.name,

    peer.cohort,

    case

      when peer.photo ~* '^data:image/(jpeg|png|webp|gif);base64,' then peer.photo

      else null

    end,

    public.cohort_profile_xp(peer.profile_data)

  from selected_profiles peer

  order by 6 desc, lower(peer.name), peer.id;

end;

$function$
;

CREATE OR REPLACE FUNCTION public.visible_profiles(requested_course_id text DEFAULT 'itss'::text)
 RETURNS TABLE(user_id uuid, value text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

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

      if administrator or public.can_view_qualification_dashboards()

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

$function$
;

-- Qualification prefixes are deliberately not restricted to the active course.
-- Admins can read progress for any qualification in their own tenant.
drop policy if exists "scope learner state to assignments" on public.app_state;
create policy "scope learner state to assignments" on public.app_state
  as restrictive for select to authenticated using (
    tenant_id = public.current_tenant() and (
      public.is_admin() or user_id = auth.uid()
      or (public.can_view_qualification_dashboards()
        and key ~ '^itss\.(progress|poe|checklist)\.')
      or (key ~ '^itss\.(progress|poe|checklist|notes|noteorder|notetitles)\.'
        and public.can_access_assigned_learner(
          public.qualification_state_profile_id(key), user_id::text))
      or (key ~ '^itss\.lessonquiz\.[^.]+\.'
        and public.can_access_assigned_learner(public.qualification_state_profile_id(key), user_id::text))
    )
  );

commit;
notify pgrst, 'reload schema';
