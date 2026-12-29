-- 0095 follow-up: a POST + deactivate loop could grow nfc_tags without bound (the 20 cap counts active tags only).
-- Inserts now also stop at 200 rows per user, active or not. 0 users are near it live. Same lock and same body otherwise.
CREATE OR REPLACE FUNCTION public.nfc_tags_cap_active()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    perform pg_advisory_xact_lock(hashtextextended('nfc_tags:' || new.user_id::text, 0));
    if (select count(*) from nfc_tags where user_id = new.user_id and is_active and id <> new.id) >= 20 then
      raise exception 'You can pair up to 20 bottles.' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'INSERT' and (select count(*) from nfc_tags where user_id = new.user_id) >= 200 then
    raise exception 'This account has paired too many bottles. Contact support to pair more.' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;
