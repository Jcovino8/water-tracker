-- 0131: group reports (kind 'other', context.report = 'group') name the group in the moderator push. Live body otherwise unchanged.
CREATE OR REPLACE FUNCTION public.notify_new_report()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mod uuid; nid uuid; secret text := (select value from app_secrets where key = 'coach_cron_secret');
begin
  begin mod := (select value from app_secrets where key = 'moderator_user_id')::uuid; exception when others then mod := null; end;
  if mod is null then return new; end if;
  insert into coach_notifications (user_id, kind, title, body, url, local_day)
  values (mod, 'report',
          case when new.context->>'report' = 'group' then left('Group report: ' || coalesce(new.context->>'group_name', 'a group'), 120) else 'New report: ' || new.kind end,
          left(new.reason || coalesce(' · ' || new.details, ''), 160), '/moderation', (now() at time zone public.user_tz(mod))::date)
  returning id into nid;
  perform net.http_post(url := 'https://wlxxncpqcejeeapxpxvf.supabase.co/functions/v1/coach-push',
    headers := jsonb_build_object('Content-Type','application/json','x-coach-secret',secret),
    body := jsonb_build_object('action','notify','id',nid), timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'report notification failed: %', sqlerrm; return new;
end $function$;
