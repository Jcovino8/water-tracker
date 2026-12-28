-- Push every existing member when someone new joins a group (separate from the in-app system message).
create or replace function public.notify_group_join()
returns trigger language plpgsql security definer set search_path = public as $$
declare who text; gname text; m record; nid uuid;
  secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  if new.role = 'owner' then return new; end if; -- group creation, nobody to tell
  select coalesce(nullif(display_name, ''), username, 'Someone') into who from profiles where id = new.user_id;
  select name into gname from social_groups where id = new.group_id;
  for m in
    select sm.user_id from social_group_members sm
     where sm.group_id = new.group_id and sm.user_id <> new.user_id
       and exists (select 1 from push_subscriptions ps where ps.user_id = sm.user_id)
  loop
    insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
    values (m.user_id, 'group_join', left(coalesce(gname, 'Your group'), 60),
            format('%s just joined. Say hi and get ready for some competition.', left(coalesce(who, 'Someone'), 40)),
            '/groups/' || new.group_id, (now() at time zone public.user_tz(m.user_id))::date, new.user_id)
    returning id into nid;
    perform net.http_post(
      url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', secret),
      body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  end loop;
  return new;
exception when others then
  raise warning 'group join notification failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.notify_group_join() from public, anon, authenticated;
drop trigger if exists notify_group_join on public.social_group_members;
create trigger notify_group_join after insert on public.social_group_members for each row execute function public.notify_group_join();

-- Social pushes don't count against the coach's daily reminder budget.
do $$
declare def text := pg_get_functiondef('public.coach_claim_notifications(uuid)'::regprocedure);
begin
  if position('''group_join''' in def) = 0 then
    execute replace(def, $r$'group_invite')$r$, $r$'group_invite', 'group_join')$r$);
  end if;
end $$;
