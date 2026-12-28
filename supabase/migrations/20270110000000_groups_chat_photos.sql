-- Groups, WHOOP-style: group photo, group chat (realtime), period leaderboards (today / this week /
-- this month), unread counts, and automatic activity posts (member joined, member hit their goal).

-- ---------------------------------------------------------------- group photo + read tracking
alter table public.social_groups add column if not exists photo_url text check (photo_url is null or length(photo_url) <= 500);
alter table public.social_group_members add column if not exists last_read_at timestamptz not null default now();

-- ---------------------------------------------------------------- messages
create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.social_groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'system')),
  body text not null check (length(body) between 1 and 1000),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists group_messages_group_time_idx on public.group_messages (group_id, created_at desc);
alter table public.group_messages enable row level security;
alter table public.group_messages replica identity full;

drop policy if exists group_messages_select_members on public.group_messages;
create policy group_messages_select_members on public.group_messages
  for select to authenticated using (public.is_social_group_member(group_id, (select auth.uid())));

-- Members may post their own plain-text messages only. System posts come from triggers.
drop policy if exists group_messages_insert_own on public.group_messages;
create policy group_messages_insert_own on public.group_messages
  for insert to authenticated with check (
    user_id = (select auth.uid()) and kind = 'text' and public.is_social_group_member(group_id, (select auth.uid())));

drop policy if exists group_messages_delete_own on public.group_messages;
create policy group_messages_delete_own on public.group_messages
  for delete to authenticated using (user_id = (select auth.uid()) and kind = 'text');

-- Simple flood control: 20 messages per minute per user.
create or replace function public.group_message_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'text' and (select count(*) from group_messages
      where user_id = new.user_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little.' using errcode = 'P0001';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists group_message_rate_limit on public.group_messages;
create trigger group_message_rate_limit before insert on public.group_messages
  for each row execute function public.group_message_rate_limit();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'group_messages') then
    alter publication supabase_realtime add table public.group_messages;
  end if;
end $$;

-- ---------------------------------------------------------------- activity posts
create or replace function public.group_member_joined_post()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role <> 'owner' then
    insert into group_messages (group_id, user_id, kind, body, meta)
    values (new.group_id, new.user_id, 'system', 'joined the group', jsonb_build_object('type', 'joined'));
  end if;
  return new;
end;
$$;
drop trigger if exists group_member_joined_post on public.social_group_members;
create trigger group_member_joined_post after insert on public.social_group_members
  for each row execute function public.group_member_joined_post();

-- Post "hit their goal" to each of the user's groups the moment a log crosses today's goal.
create or replace function public.group_goal_hit_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_tz text := public.user_tz(new.user_id);
  v_day date := public.tally_day_in(new.created_at, v_tz);
  v_goal numeric;
  v_after numeric;
begin
  if v_day <> (now() at time zone v_tz)::date then return new; end if;
  if not exists (select 1 from social_group_members where user_id = new.user_id) then return new; end if;
  select coalesce((select daily_goal_oz from tracker_settings where id = new.user_id), 128)
       + coalesce((select sum(oz) from daily_adjustments where user_id = new.user_id and local_day = v_day), 0)
    into v_goal;
  -- Total up to and including this entry (stable ordering, so multi-row inserts post only once).
  select coalesce(sum(amount_oz), 0) into v_after from water_entries
   where user_id = new.user_id and public.tally_day_in(created_at, v_tz) = v_day
     and (created_at < new.created_at or (created_at = new.created_at and id <= new.id));
  if v_after >= v_goal and v_after - new.amount_oz < v_goal then
    insert into group_messages (group_id, user_id, kind, body, meta)
    select m.group_id, new.user_id, 'system', 'hit their daily goal',
           jsonb_build_object('type', 'goal', 'oz', round(v_after), 'goal', round(v_goal), 'day', v_day)
    from social_group_members m
    where m.user_id = new.user_id
      and not exists (select 1 from group_messages gm where gm.group_id = m.group_id and gm.user_id = new.user_id
                        and gm.kind = 'system' and gm.meta->>'type' = 'goal' and gm.meta->>'day' = v_day::text);
  end if;
  return new;
end;
$$;
drop trigger if exists group_goal_hit_post on public.water_entries;
create trigger group_goal_hit_post after insert on public.water_entries
  for each row execute function public.group_goal_hit_post();

-- ---------------------------------------------------------------- group detail + leaderboard
create or replace function public.get_group(p_group_id uuid, p_period text default 'week')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_today date := public.tally_today();
  v_period text := case when p_period in ('today', 'week', 'month') then p_period else 'week' end;
  v_start date;
  res jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_group_members where group_id = p_group_id and user_id = uid) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  v_start := case v_period when 'today' then v_today
                           when 'week' then date_trunc('week', v_today)::date
                           else date_trunc('month', v_today)::date end;

  with mem as (
    select m.user_id, m.role, m.created_at as joined_at, public.user_tz(m.user_id) as tz
    from social_group_members m where m.group_id = p_group_id
  ),
  days as (select s::date as day from generate_series(v_start, v_today, interval '1 day') s),
  daily as (
    select mem.user_id, public.tally_day_in(e.created_at, mem.tz) as day, sum(e.amount_oz) as oz
    from mem join water_entries e on e.user_id = mem.user_id
    where e.created_at >= (v_start - 1)::timestamp at time zone 'UTC'
    group by 1, 2
  ),
  goals as (
    select mem.user_id, d.day,
           coalesce(ts.daily_goal_oz, 128) + coalesce((select sum(a.oz) from daily_adjustments a where a.user_id = mem.user_id and a.local_day = d.day), 0) as goal,
           coalesce(dl.oz, 0) as oz
    from mem cross join days d
    left join tracker_settings ts on ts.id = mem.user_id
    left join daily dl on dl.user_id = mem.user_id and dl.day = d.day
  ),
  agg as (
    select user_id, sum(oz) as oz, sum(goal) as goal, count(*) filter (where oz >= goal) as goal_days,
           max(oz) filter (where day = v_today) as today_oz, max(goal) filter (where day = v_today) as today_goal
    from goals group by user_id
  ),
  board as (
    select pr.id, pr.username, pr.display_name, pr.avatar_url, mem.role, mem.joined_at,
           (pr.id = uid) as is_me, (pr.id = uid or pr.friends_can_view_summary) as visible,
           a.oz, a.goal, a.goal_days, a.today_oz, a.today_goal
    from mem join profiles pr on pr.id = mem.user_id left join agg a on a.user_id = mem.user_id
  )
  select jsonb_build_object(
    'group', (select jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'photo_url', g.photo_url,
                'join_code', g.join_code, 'is_owner', g.owner_id = uid, 'created_at', g.created_at,
                'member_count', (select count(*) from mem))
              from social_groups g where g.id = p_group_id),
    'period', v_period, 'start', v_start, 'today', v_today, 'days', (select count(*) from days),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'username', username, 'display_name', display_name, 'avatar_url', avatar_url,
        'role', role, 'is_me', is_me, 'visible', visible,
        'oz', case when visible then round(coalesce(oz, 0), 1) end,
        'goal_oz', case when visible then round(goal) end,
        'pct', case when visible then round(least(coalesce(oz, 0) / nullif(goal, 0), 9.99) * 100) end,
        'goal_days', case when visible then goal_days end,
        'today_pct', case when visible then round(least(coalesce(today_oz, 0) / nullif(today_goal, 0), 9.99) * 100) end)
        order by visible desc, coalesce(oz, 0) / nullif(goal, 0) desc nulls last, oz desc nulls last) from board), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;

-- The user's groups with photo, last message and unread count (for the Groups list).
create or replace function public.get_my_groups()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'last_at' desc nulls last), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', g.id, 'name', g.name, 'description', g.description, 'photo_url', g.photo_url, 'join_code', g.join_code,
      'is_owner', g.owner_id = auth.uid(),
      'member_count', (select count(*) from social_group_members x where x.group_id = g.id),
      'unread', (select count(*) from group_messages gm where gm.group_id = g.id and gm.created_at > m.last_read_at
                   and gm.user_id is distinct from auth.uid()),
      'last_message', (select jsonb_build_object('body', gm.body, 'kind', gm.kind, 'name', p.display_name, 'is_me', gm.user_id = auth.uid())
                       from group_messages gm left join profiles p on p.id = gm.user_id
                       where gm.group_id = g.id order by gm.created_at desc limit 1),
      'last_at', coalesce((select max(gm.created_at) from group_messages gm where gm.group_id = g.id), g.created_at)
    ) as x
    from social_groups g join social_group_members m on m.group_id = g.id and m.user_id = auth.uid()
  ) s;
$$;

create or replace function public.mark_group_read(p_group_id uuid)
returns void language sql security definer set search_path = public as $$
  update social_group_members set last_read_at = now() where group_id = p_group_id and user_id = auth.uid();
$$;

-- Owner-only edits with validation.
create or replace function public.update_social_group(p_group_id uuid, p_name text default null, p_description text default null, p_photo_url text default null, p_clear_photo boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from social_groups where id = p_group_id and owner_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'Only the group owner can edit it.');
  end if;
  if p_name is not null and length(btrim(p_name)) not between 1 and 40 then
    return jsonb_build_object('ok', false, 'error', 'Name must be 1–40 characters.');
  end if;
  if p_photo_url is not null and p_photo_url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/avatars/' then
    return jsonb_build_object('ok', false, 'error', 'Invalid photo.');
  end if;
  update social_groups set
    name = coalesce(nullif(btrim(p_name), ''), name),
    description = case when p_description is null then description else nullif(left(btrim(p_description), 160), '') end,
    photo_url = case when p_clear_photo then null else coalesce(p_photo_url, photo_url) end,
    updated_at = now()
  where id = p_group_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Owner can remove a member.
create or replace function public.remove_group_member(p_group_id uuid, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from social_groups where id = p_group_id and owner_id = auth.uid()) or p_user_id = auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'Not allowed.');
  end if;
  delete from social_group_members where group_id = p_group_id and user_id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_group(uuid, text) from public, anon;
revoke all on function public.get_my_groups() from public, anon;
revoke all on function public.mark_group_read(uuid) from public, anon;
revoke all on function public.update_social_group(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.remove_group_member(uuid, uuid) from public, anon;
revoke all on function public.group_goal_hit_post() from public, anon, authenticated;
revoke all on function public.group_member_joined_post() from public, anon, authenticated;
revoke all on function public.group_message_rate_limit() from public, anon, authenticated;
grant execute on function public.get_group(uuid, text) to authenticated;
grant execute on function public.get_my_groups() to authenticated;
grant execute on function public.mark_group_read(uuid) to authenticated;
grant execute on function public.update_social_group(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
