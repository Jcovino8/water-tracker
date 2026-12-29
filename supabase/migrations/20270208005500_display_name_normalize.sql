-- 0119: harden display names and group text against impersonation and notification spoofing.
-- 1. clean_display_text strips control characters (including newlines) and invisible format characters
--    (zero-width, bidi overrides and isolates, BOM, soft hyphen), collapses whitespace and trims.
--    Used for single-line fields: profiles.display_name and social_groups.name.
-- 2. strip_bidi_controls strips only the invisible format characters and other control characters,
--    keeping newlines and tabs. Used for multi-line fields: social_groups.description and group_messages.body.
-- 3. is_reserved_display_name now normalizes before matching: NFKC, lowercase, common Cyrillic/Greek
--    look-alikes and 0 -> o, then drops everything except a-z. Rejects any name containing "fathom",
--    and names that are exactly coach / support / admin / moderator style titles.
--    Names with no Latin letters (for example 李明) normalize to '' and pass. José passes.
-- Additive: same signatures. Existing rows are untouched (0 live rows contain control or format characters,
-- and 0 are reserved under the old rule). The update path still only rejects a name when it changes.

create or replace function public.clean_display_text(t text)
 returns text
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select case when t is null then null else
    btrim(regexp_replace(
      regexp_replace(t, '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]', '', 'g'),
      '[[:cntrl:][:space:]\u00A0\u2028\u2029]+', ' ', 'g'))
  end;
$function$;

create or replace function public.strip_bidi_controls(t text)
 returns text
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select case when t is null then null else
    regexp_replace(
      regexp_replace(t, '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]', '', 'g'),
      '[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]', '', 'g')
  end;
$function$;

create or replace function public.is_reserved_display_name(n text)
 returns boolean
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  with k as (
    select regexp_replace(
      translate(lower(normalize(public.clean_display_text(coalesce(n, '')), NFKC)),
        -- Cyrillic а е о р с у х і ј һ к м т в н and Greek α ο ι κ ν τ ρ, plus digit zero
        'аеорсухіјһкмтвнαοικντρ0',
        'aeopcyxijhkmtbhaoikvtpo'),
      '[^a-z]', '', 'g') as s
  )
  select coalesce(
    regexp_replace(lower(trim(n)), '\s+', ' ', 'g')
      ~ '^(the )?(fathom|fathom app|fathom hydration)( (support|team|staff|official|admin|help|moderator|moderation|security))?$'
    or (select s like '%fathom%' or s in ('coach', 'thecoach', 'yourcoach', 'aicoach', 'coachai', 'hydrationcoach',
                                          'support', 'admin', 'administrator', 'moderator', 'moderation', 'staff',
                                          'official', 'helpdesk', 'security', 'system')
          from k),
  false);
$function$;

create or replace function public.profiles_filter()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  new.display_name := mask_objectionable(public.clean_display_text(new.display_name));
  if tg_op = 'INSERT' and coalesce(new.display_name, '') = '' then new.display_name := 'New User'; end if;
  new.bio := mask_objectionable(public.strip_bidi_controls(new.bio));
  if has_objectionable(new.username) or public.is_reserved_username(new.username) then
    if tg_op = 'INSERT' then new.username := null;
    elsif new.username is distinct from old.username then raise exception 'Pick a different username.' using errcode = '22023';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.display_name is distinct from old.display_name and coalesce(new.display_name, '') = '' then
    raise exception 'Pick a different name.' using errcode = '22023';
  end if;
  if public.is_reserved_display_name(new.display_name) then
    if tg_op = 'INSERT' then new.display_name := 'New User';
    elsif new.display_name is distinct from old.display_name then raise exception 'Pick a different name.' using errcode = '22023';
    end if;
  end if;
  return new;
end $function$;

create or replace function public.social_groups_filter()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  new.name := mask_objectionable(public.clean_display_text(new.name));
  new.description := mask_objectionable(public.strip_bidi_controls(new.description));
  return new;
end $function$;

create or replace function public.group_messages_filter()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin new.body := mask_objectionable(public.strip_bidi_controls(new.body)); return new; end $function$;

revoke all on function public.clean_display_text(text) from public, anon;
revoke all on function public.strip_bidi_controls(text) from public, anon;
grant execute on function public.clean_display_text(text) to authenticated, service_role;
grant execute on function public.strip_bidi_controls(text) to authenticated, service_role;
