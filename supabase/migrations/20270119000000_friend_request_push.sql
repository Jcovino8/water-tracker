-- Push notifications for friend requests (to the recipient) and acceptances (to the requester).
create or replace function public.notify_friendship_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  target uuid; sender uuid; k text; ti text; bo text; sender_name text; nid uuid;
begin
  if new.status = 'pending' and (tg_op = 'INSERT' or old.status is distinct from 'pending' or old.requester_id <> new.requester_id) then
    target := new.addressee_id; sender := new.requester_id; k := 'friend_request';
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    target := new.requester_id; sender := new.addressee_id; k := 'friend_accepted';
  else
    return new;
  end if;
  -- Only users with a registered device; at most one per sender/kind per day.
  if not exists (select 1 from push_subscriptions where user_id = target) then return new; end if;
  if exists (select 1 from coach_notifications where user_id = target and sender_id = sender and kind = k and sent_at > now() - interval '24 hours') then return new; end if;

  select coalesce(nullif(display_name, ''), username, 'Someone') into sender_name from profiles where id = sender;
  sender_name := left(coalesce(sender_name, 'Someone'), 40);
  if k = 'friend_request' then
    ti := 'New friend request'; bo := format('%s wants to be friends on Tally. Tap to accept.', sender_name);
  else
    ti := 'Friend request accepted'; bo := format('You and %s are now friends. Time for a little friendly competition.', sender_name);
  end if;

  insert into coach_notifications (user_id, kind, title, body, url, local_day, sender_id)
  values (target, k, ti, bo, '/social', (now() at time zone public.user_tz(target))::date, sender)
  returning id into nid;

  perform net.http_post(
    url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-secret', (select value from app_secrets where key = 'coach_cron_secret')),
    body := jsonb_build_object('action', 'notify', 'id', nid),
    timeout_milliseconds := 10000);
  return new;
exception when others then
  -- Never block the friendship change because a notification failed.
  raise warning 'friend notification failed: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.notify_friendship_change() from public, anon, authenticated;
drop trigger if exists notify_friendship_change on public.friendships;
create trigger notify_friendship_change after insert or update of status, requester_id on public.friendships
  for each row execute function public.notify_friendship_change();

-- Social notifications shouldn't use up the coach's daily reminder budget.
do $$
declare def text := pg_get_functiondef('public.coach_claim_notifications(uuid)'::regprocedure);
begin
  if position('''friend_request''' in def) = 0 then
    execute replace(def, $r$cn.kind not in ('test', 'nudge')$r$, $r$cn.kind not in ('test', 'nudge', 'friend_request', 'friend_accepted', 'weekly_reset')$r$);
  end if;
end $$;

-- Realtime so the Crew tab badge updates when a request arrives.
do $$ begin
  alter publication supabase_realtime add table public.friendships;
exception when duplicate_object then null; end $$;

-- Pending incoming friend requests, for the Crew tab badge.
create or replace function public.get_incoming_request_count()
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from friendships where addressee_id = auth.uid() and status = 'pending';
$$;
revoke all on function public.get_incoming_request_count() from public, anon;
grant execute on function public.get_incoming_request_count() to authenticated;
