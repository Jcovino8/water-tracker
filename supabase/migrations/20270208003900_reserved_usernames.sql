-- 0104: reserve usernames (and a few display names) that look like official Fathom staff accounts.
-- Additive: no existing rows match (checked: 0 usernames). Function bodies copied from live pg_get_functiondef.

create or replace function public.is_reserved_username(u text)
 returns boolean
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(
    lower(u) ~ '^(fathom|tally|support|help|helpdesk|admin|administrator|mod|mods|moderator|moderation|staff|team|official|security|system|root|appreview|review|apple|google|null|undefined)[_0-9]*$'
    or position('fathom' in lower(u)) > 0,
  false);
$function$;

create or replace function public.is_reserved_display_name(n text)
 returns boolean
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(
    regexp_replace(lower(trim(n)), '\s+', ' ', 'g')
      ~ '^(the )?(fathom|fathom app|fathom hydration)( (support|team|staff|official|admin|help|moderator|moderation|security))?$',
  false);
$function$;

CREATE OR REPLACE FUNCTION public.is_username_available(candidate text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select lower(trim(candidate)) ~ '^[a-z0-9_]{3,24}$'
    and not public.is_reserved_username(lower(trim(candidate)))
    and not exists (select 1 from public.profiles where username = lower(trim(candidate)));
$function$;

CREATE OR REPLACE FUNCTION public.profiles_filter()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.display_name := mask_objectionable(new.display_name);
  new.bio := mask_objectionable(new.bio);
  if has_objectionable(new.username) or public.is_reserved_username(new.username) then
    if tg_op = 'INSERT' then new.username := null;
    elsif new.username is distinct from old.username then raise exception 'Pick a different username.' using errcode = '22023';
    end if;
  end if;
  if public.is_reserved_display_name(new.display_name) then
    if tg_op = 'INSERT' then new.display_name := 'New User';
    elsif new.display_name is distinct from old.display_name then raise exception 'Pick a different name.' using errcode = '22023';
    end if;
  end if;
  return new;
end $function$;
