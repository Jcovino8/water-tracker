-- 0190: text messages never carry meta (the app doesn't set it); stop unbounded client-supplied JSON being stored and broadcast.
-- Live body copied via pg_get_functiondef; only the meta line is new.
CREATE OR REPLACE FUNCTION public.group_message_rate_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.kind = 'text' and (select count(*) from group_messages
      where user_id = new.user_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little.' using errcode = 'P0001';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  if new.kind = 'text' then new.meta := '{}'::jsonb; end if;
  return new;
end;
$function$;
