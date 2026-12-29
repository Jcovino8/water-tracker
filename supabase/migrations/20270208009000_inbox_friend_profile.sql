alter table public.profiles add column if not exists inbox_seen_at timestamptz;

create or replace function public.get_inbox()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); seen timestamptz; items jsonb;
begin
  if me is null then return jsonb_build_object('items','[]'::jsonb,'unread',0); end if;
  select inbox_seen_at into seen from profiles where id = me;
  with blocked as (
    select blocked_id as uid from user_blocks where blocker_id = me
    union select blocker_id from user_blocks where blocked_id = me
  ), raw as (
    select 'friend_request' kind, f.id::text ref, f.requester_id actor, null::text title, null::text body, null::text url, f.created_at at, true actionable
      from friendships f where f.addressee_id = me and f.status = 'pending'
    union all
    select 'friend_accepted', f.id::text, f.addressee_id, null, null, null, coalesce(f.updated_at, f.created_at), false
      from friendships f where f.requester_id = me and f.status = 'accepted' and coalesce(f.updated_at, f.created_at) > now() - interval '30 days'
    union all
    select 'group_invite', i.id::text, i.inviter_id, g.name, null, null, i.created_at, true
      from group_invites i join social_groups g on g.id = i.group_id where i.invitee_id = me and i.status = 'pending'
    union all
    select 'challenge_invite', c.id::text, c.creator_id, c.name, null, '/challenges/' || c.id, c.created_at, true
      from challenge_members m join challenges c on c.id = m.challenge_id
      where m.user_id = me and m.status = 'invited' and c.ends_at > now() and c.creator_id <> me
    union all
    select 'group_message', g.id::text,
           (select gm.user_id from group_messages gm where gm.group_id = g.id and gm.created_at > m.last_read_at and gm.user_id is distinct from me order by gm.created_at desc limit 1),
           g.name, u.n || case when u.n = 1 then ' new message' else ' new messages' end, '/groups/' || g.id || '?tab=chat', u.last_at, false
      from social_group_members m join social_groups g on g.id = m.group_id
      cross join lateral (select count(*) n, max(gm.created_at) last_at from group_messages gm
                          where gm.group_id = g.id and gm.created_at > m.last_read_at and gm.user_id is distinct from me
                            and not exists (select 1 from user_blocks b where b.blocker_id = me and b.blocked_id = gm.user_id)) u
      where m.user_id = me and u.n > 0
    union all
    select n.kind, n.id::text, n.sender_id, n.title, n.body, n.url, n.sent_at, false
      from coach_notifications n where n.user_id = me and n.sent_at > now() - interval '30 days'
        and n.kind not in ('report','group_message','friend_request','friend_accepted','group_invite','challenge_invite')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', r.kind, 'ref', r.ref, 'title', r.title, 'body', r.body, 'url', r.url, 'at', r.at, 'actionable', r.actionable,
      'actor', case when p.id is null then null else jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name,''), p.username, 'A friend'), 'avatar_url', p.avatar_url) end,
      'unread', seen is null or r.at > seen
    ) order by r.at desc), '[]'::jsonb) into items
  from (select * from raw where actor is null or actor not in (select uid from blocked) order by at desc limit 50) r
  left join profiles p on p.id = r.actor;
  return jsonb_build_object('items', items, 'unread', (select count(*) from jsonb_array_elements(items) e where (e->>'unread')::boolean));
end $$;

create or replace function public.mark_inbox_seen()
returns void language sql security definer set search_path = public as $$
  update profiles set inbox_seen_at = now() where id = auth.uid();
$$;

create or replace function public.get_friend_profile(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); p profiles%rowtype; ov jsonb; shares boolean; old_sub text; old_claims text; isf boolean;
begin
  if me is null then raise exception 'not signed in'; end if;
  select * into p from profiles where id = p_user;
  if not found then raise exception 'not found'; end if;
  isf := p_user = me or public.are_friends(me, p_user);
  if not isf and exists (select 1 from user_blocks b where (b.blocker_id = me and b.blocked_id = p_user) or (b.blocker_id = p_user and b.blocked_id = me)) then raise exception 'not found'; end if;
  shares := isf and (p_user = me or coalesce(p.friends_can_view_summary, true));
  if shares then
    old_sub := current_setting('request.jwt.claim.sub', true);
    old_claims := current_setting('request.jwt.claims', true);
    perform set_config('request.jwt.claim.sub', p_user::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
    begin
      ov := public.get_hydration_overview(30) || jsonb_build_object('tap_oz', public.get_my_tap_oz());
    exception when others then ov := null;
    end;
    perform set_config('request.jwt.claim.sub', coalesce(old_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(old_claims, ''), true);
  end if;
  return jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name,''), p.username, 'Friend'), 'username', p.username,
    'avatar_url', p.avatar_url, 'is_friend', isf, 'shares', shares and ov is not null,
    'stats', case when ov is null then null else jsonb_build_object(
      'today_oz', ov->'today_oz', 'today_goal_oz', ov->'today_goal_oz', 'current_streak', ov->'current_streak',
      'best_streak', ov->'best_streak', 'goal_days', ov->'goal_days', 'active_days', ov->'active_days',
      'lifetime_oz', ov->'lifetime_oz', 'total_logs', ov->'total_logs', 'nfc_logs', ov->'nfc_logs', 'first_day', ov->'first_day', 'tap_oz', ov->'tap_oz',
      'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', d->'date', 'oz', d->'oz', 'goal', d->'goal')), '[]'::jsonb)
                from jsonb_array_elements(ov->'daily') d)) end);
end $$;

revoke all on function public.get_inbox(), public.mark_inbox_seen(), public.get_friend_profile(uuid) from public, anon;
grant execute on function public.get_inbox(), public.mark_inbox_seen(), public.get_friend_profile(uuid) to authenticated;
