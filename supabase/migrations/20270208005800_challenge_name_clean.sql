-- 0119 follow-up: challenge names get the same control/bidi/zero-width cleanup as display and group names
-- (clean_display_text from 5500), so a name can't add fake lines to the invite UI or pushes.
create or replace function public.challenges_filter()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  new.name := mask_objectionable(public.clean_display_text(new.name));
  if coalesce(new.name, '') = '' then new.name := 'Challenge'; end if;
  return new;
end $function$;
