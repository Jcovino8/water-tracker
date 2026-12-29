-- Issue 0004: group chat / join pushes must not reach people who blocked the
-- sender (or whom the sender blocked). App Store guideline 1.2.

create or replace function public.notify_group_message()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare who text; gname text; m record; nid uuid;
  secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  if new.kind <> 'text' or new.user_id is null then return new; end if;
  select coalesce(nullif(display_name, ''), username, 'Someone') into who from profiles where id = new.user_id;
  select name into gname from social_groups where id = new.group_id;
  for m in
    select sm.user_id from social_group_members sm
     where sm.group_id = new.group_id and sm.user_id <> new.user_id
       and exists (select 1 from push_subscriptions ps where ps.user_id = sm.user_id)
       and not exists (select 1 from user_blocks b
                        where (b.blocker_id = sm.user_id and b.blocked_id = new.user_id)
                           or (b.blocker_id = new.user_id and b.blocked_id = sm.user_id))
       -- At most one chat push per person per group every 2 minutes, so a burst of texts doesn't spam.
       and not exists (select 1 from coach_notifications cn where cn.user_id = sm.user_id and cn.kind = 'group_message'
                         and cn.url = '/groups/' || new.group_id and cn.sent_at > now() - interval '2 minutes')
  loop
    insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
    values (m.user_id, 'group_message', left(coalesce(gname, 'Your group'), 60),
            left(coalesce(who, 'Someone'), 40) || ': ' || left(new.body, 140),
            '/groups/' || new.group_id, (now() at time zone public.user_tz(m.user_id))::date, new.user_id)
    returning id into nid;
    perform net.http_post(
      url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', secret),
      body := jsonb_build_object('action', 'notify', 'id', nid), timeout_milliseconds := 10000);
  end loop;
  return new;
exception when others then
  raise warning 'group message notification failed: %', sqlerrm;
  return new;
end;
$function$;

create or replace function public.notify_group_join()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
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
       and not exists (select 1 from user_blocks b
                        where (b.blocker_id = sm.user_id and b.blocked_id = new.user_id)
                           or (b.blocker_id = new.user_id and b.blocked_id = sm.user_id))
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
$function$;

revoke all on function public.notify_group_message() from public, anon, authenticated;
revoke all on function public.notify_group_join() from public, anon, authenticated;
