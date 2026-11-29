-- Keep a stable display-name snapshot for both participants. Previously only
-- sender_name was stored, so a recipient who never replied could render as
-- "Unknown" when their profile was no longer in the current contact filter.
alter table public.chat_messages
  add column if not exists recipient_name text;

-- Recover names from a reply in the same conversation where possible.
update public.chat_messages message
set recipient_name = (
  select candidate.sender_name
  from public.chat_messages candidate
  where candidate.tenant_id = message.tenant_id
    and candidate.sender_user_id = message.recipient_user_id
    and candidate.sender_name <> ''
  order by candidate.sent_at desc
  limit 1
)
where nullif(btrim(message.recipient_name), '') is null
  and exists (
    select 1 from public.chat_messages candidate
    where candidate.tenant_id = message.tenant_id
      and candidate.sender_user_id = message.recipient_user_id
      and candidate.sender_name <> ''
  );

-- For recipients who never replied, recover the name from synchronized
-- profile snapshots using either the recorded profile id or auth user id.
update public.chat_messages message
set recipient_name = (
  select person.value ->> 'name' as display_name
  from public.app_state state
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(state.value::jsonb) = 'array'
      then state.value::jsonb else '[]'::jsonb end
  ) person(value)
  where state.tenant_id = message.tenant_id
    and state.key = 'itss.profiles'
    and nullif(btrim(person.value ->> 'name'), '') is not null
    and (
      person.value ->> 'id' = message.recipient_profile_id
      or person.value ->> 'cloudUserId' = message.recipient_user_id::text
      or state.user_id = message.recipient_user_id
    )
  order by
    (person.value ->> 'id' = message.recipient_profile_id) desc,
    (person.value ->> 'cloudUserId' = message.recipient_user_id::text) desc
  limit 1
)
where nullif(btrim(message.recipient_name), '') is null
  and exists (
    select 1
    from public.app_state state
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(state.value::jsonb) = 'array'
        then state.value::jsonb else '[]'::jsonb end
    ) person(value)
    where state.tenant_id = message.tenant_id
      and state.key = 'itss.profiles'
      and nullif(btrim(person.value ->> 'name'), '') is not null
      and (
        person.value ->> 'id' = message.recipient_profile_id
        or person.value ->> 'cloudUserId' = message.recipient_user_id::text
        or state.user_id = message.recipient_user_id
      )
  );
