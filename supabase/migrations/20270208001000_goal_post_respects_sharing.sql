-- Issue 0052: the "hit their daily goal" group post revealed oz and goal for members who turned off
-- "Share totals with friends" (get_group already hides them). Skip the post for those members.
create or replace function public.group_goal_hit_post()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  v_tz text := public.user_tz(new.user_id);
  v_day date := public.tally_day_in(new.created_at, v_tz);
  v_goal numeric;
  v_after numeric;
begin
  if v_day <> (now() at time zone v_tz)::date then return new; end if;
  if not exists (select 1 from social_group_members where user_id = new.user_id) then return new; end if;
  if not coalesce((select friends_can_view_summary from profiles where id = new.user_id), true) then return new; end if;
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
$function$;
