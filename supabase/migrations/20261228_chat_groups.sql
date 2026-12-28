begin;

create table public.chat_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null,
  course_id text,
  name text not null check (length(btrim(name)) between 1 and 80),
  kind text not null default 'group' check (kind in ('group','admin')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check ((kind='admin' and course_id is null) or (kind='group' and course_id is not null))
);
create unique index chat_groups_one_admin on public.chat_groups(tenant_id) where kind='admin';
create index chat_groups_course on public.chat_groups(tenant_id,course_id);
create table public.chat_group_members (
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_id text not null,
  primary key (group_id,user_id)
);
create index chat_group_members_user on public.chat_group_members(user_id,group_id);
create table public.chat_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.chat_groups(id) on delete cascade,
  sender_user_id uuid not null,
  sender_name text not null,
  body text not null check (length(btrim(body)) between 1 and 5000),
  sent_at timestamptz not null default now()
);
create index chat_group_messages_order on public.chat_group_messages(group_id,sent_at desc,id desc);

-- Never accept a client-supplied role, tenant or membership decision.
create function public.can_access_chat_group(p_group_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare target public.chat_groups; mine public.chat_group_members; context record;
begin
  if auth.uid() is null then return false; end if;
  select * into target from public.chat_groups where id=p_group_id and tenant_id=public.current_tenant();
  if not found then return false; end if;
  if target.kind='admin' then return coalesce(public.is_admin(),false); end if;
  select * into mine from public.chat_group_members where group_id=p_group_id and user_id=auth.uid();
  if not found then return false; end if;
  select * into context from public.chat_profile_context(null,auth.uid());
  if context.profile_id is null or not coalesce(public.chat_course_user_member(context.profile_id,auth.uid(),target.course_id),false) then return false; end if;
  -- Recheck assignments and cohorts, including after a learner is moved.
  return not exists (
    select 1 from public.chat_group_members member
    left join lateral public.chat_profile_context(null,member.user_id) peer on true
    where member.group_id=p_group_id and member.user_id<>auth.uid()
      and (peer.profile_id is null or (
        not exists (select 1 from public.admins administrator where administrator.user_id=member.user_id and administrator.tenant_id=target.tenant_id)
        and not coalesce(public.chat_pair_allowed(context.profile_id,auth.uid(),peer.profile_id,member.user_id,target.course_id,context.cohort_id),false)
      ))
  );
end;
$$;

create function public.create_chat_group(p_name text,p_course_id text,p_member_ids uuid[])
returns public.chat_groups language plpgsql security definer set search_path = '' as $$
declare result public.chat_groups; members uuid[]; member_id uuid; a record; b record; course text;
begin
  if auth.uid() is null or public.current_tenant() is null then raise exception 'Sign in to create a group.'; end if;
  if length(btrim(coalesce(p_name,''))) not between 1 and 80 then raise exception 'Enter a group name of 1–80 characters.'; end if;
  course := public.chat_course_key(p_course_id);
  select * into a from public.chat_profile_context(null,auth.uid());
  if a.profile_id is null or not coalesce(public.chat_course_user_member(a.profile_id,auth.uid(),course),false) then
    raise exception 'You do not have access to this qualification.';
  end if;
  select array_agg(distinct id) into members from unnest(coalesce(p_member_ids,'{}'::uuid[]) || array[auth.uid()]) id where id is not null;
  if cardinality(members) not between 2 and 100 then raise exception 'Choose 1–99 other members.'; end if;
  foreach member_id in array members loop
    if not exists (select 1 from public.account_tenants where user_id=member_id and tenant_id=public.current_tenant()) then
      raise exception 'All members must belong to your organisation.';
    end if;
    select * into b from public.chat_profile_context(null,member_id);
    if b.profile_id is null then raise exception 'A selected member has no active chat profile.'; end if;
    if b.role='Learner' and not coalesce(public.chat_course_learner_enrolled(b.profile_id,member_id,course),false) then
      raise exception 'A selected learner is not enrolled in this qualification.';
    end if;
  end loop;
  -- Non-admin pairs retain the existing qualification and assignment checks.
  -- Protected tenant admins may participate without a delivery assignment;
  -- learner enrolment and learner-to-learner cohort boundaries still apply.
  for a in select context.*, id as user_id from unnest(members) id cross join lateral public.chat_profile_context(null,id) context loop
    for b in select context.*, id as user_id from unnest(members) id cross join lateral public.chat_profile_context(null,id) context where id>a.user_id loop
      if a.role='Learner' and b.role='Learner' and a.cohort_id is distinct from b.cohort_id then
        raise exception 'Learners from different cohorts cannot share a group.';
      end if;
      if not exists (select 1 from public.admins administrator where administrator.user_id in (a.user_id,b.user_id) and administrator.tenant_id=public.current_tenant())
        and not coalesce(public.chat_pair_allowed(a.profile_id,a.user_id,b.profile_id,b.user_id,course,a.cohort_id),false) then
        raise exception 'These members cannot share a group under the current qualification and cohort assignments.';
      end if;
    end loop;
  end loop;
  insert into public.chat_groups(tenant_id,course_id,name,created_by)
    values(public.current_tenant(),course,btrim(p_name),auth.uid()) returning * into result;
  insert into public.chat_group_members(group_id,user_id,profile_id)
    select result.id,id,context.profile_id from unnest(members) id cross join lateral public.chat_profile_context(null,id) context;
  return result;
end;
$$;

-- One tenant-wide room. Membership follows the protected admins table
-- dynamically, so removed admins immediately lose access to its history.
create function public.ensure_admin_chat_group()
returns public.chat_groups language plpgsql security definer set search_path = '' as $$
declare result public.chat_groups;
begin
  if auth.uid() is null or not coalesce(public.is_admin(),false) or public.current_tenant() is null then
    raise exception 'Only administrators can open the admin group.';
  end if;
  insert into public.chat_groups(tenant_id,name,kind,created_by)
    values(public.current_tenant(),'Admin group','admin',auth.uid()) on conflict (tenant_id) where kind='admin' do nothing;
  select * into result from public.chat_groups where tenant_id=public.current_tenant() and kind='admin';
  return result;
end;
$$;

create function public.send_chat_group_message(p_group_id uuid,p_body text)
returns public.chat_group_messages language plpgsql security definer set search_path = '' as $$
declare result public.chat_group_messages; display_name text;
begin
  if not public.can_access_chat_group(p_group_id) then raise exception 'You do not have access to this group.'; end if;
  if length(btrim(coalesce(p_body,''))) not between 1 and 5000 then raise exception 'Enter a message of 1–5000 characters.'; end if;
  select coalesce(nullif(btrim(raw_user_meta_data->>'full_name'),''),nullif(btrim(raw_user_meta_data->>'name'),''),'Group member')
    into display_name from auth.users where id=auth.uid();
  insert into public.chat_group_messages(group_id,sender_user_id,sender_name,body)
    values(p_group_id,auth.uid(),left(coalesce(display_name,'Group member'),160),btrim(p_body)) returning * into result;
  return result;
end;
$$;

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.chat_group_messages enable row level security;
revoke all on public.chat_groups,public.chat_group_members,public.chat_group_messages from public,anon,authenticated;
grant select on public.chat_groups,public.chat_group_members,public.chat_group_messages to authenticated;
create policy "chat group reads" on public.chat_groups for select to authenticated using(public.can_access_chat_group(id));
create policy "chat group member reads" on public.chat_group_members for select to authenticated using(public.can_access_chat_group(group_id));
create policy "chat group message reads" on public.chat_group_messages for select to authenticated using(public.can_access_chat_group(group_id));
revoke all on function public.can_access_chat_group(uuid),public.create_chat_group(text,text,uuid[]),public.ensure_admin_chat_group(),public.send_chat_group_message(uuid,text) from public,anon;
grant execute on function public.can_access_chat_group(uuid),public.create_chat_group(text,text,uuid[]),public.ensure_admin_chat_group(),public.send_chat_group_message(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;
