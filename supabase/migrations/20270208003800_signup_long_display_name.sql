-- 0103: a display name over 60 characters (email signup or OAuth full_name) violated
-- profiles_display_name_len and aborted the auth.users insert ("Database error saving new user").
-- Truncate to 60 and fall back to a bare profile on any other insert failure.
-- Body copied from live pg_get_functiondef; only the two marked changes differ.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  new_username text := lower(nullif(trim(meta->>'username'), ''));
  new_display_name text := left(nullif(trim(coalesce(meta->>'display_name', meta->>'full_name', '')), ''), 60);
  new_gender text := meta->>'gender';
  new_height numeric;
  new_weight numeric;
  new_bottle numeric;
begin
  if new_username is not null and (
    new_username !~ '^[a-z0-9_]{3,24}$'
    or exists (select 1 from public.profiles where username = new_username)
  ) then
    new_username := null;
  end if;

  if new_gender is null or new_gender not in ('male', 'female', 'nonbinary', 'prefer_not_to_say') then
    new_gender := null;
  end if;

  begin
    new_height := (meta->>'height_inches')::numeric;
    if new_height not between 36 and 107 then new_height := null; end if;
  exception when others then new_height := null;
  end;

  begin
    new_weight := (meta->>'weight_lbs')::numeric;
    if new_weight not between 60 and 700 then new_weight := null; end if;
  exception when others then new_weight := null;
  end;

  begin
    new_bottle := round((meta->>'bottle_size_oz')::numeric);
    if new_bottle not between 4 and 128 then new_bottle := null; end if;
  exception when others then new_bottle := null;
  end;

  begin
    insert into public.profiles (id, username, display_name, gender, height_inches, weight_lbs)
    values (new.id, new_username, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight)
    on conflict (id) do nothing;
  exception
    when unique_violation then
      insert into public.profiles (id, display_name, gender, height_inches, weight_lbs)
      values (new.id, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight)
      on conflict (id) do nothing;
    when others then
      -- A check or filter problem in the metadata must never block account creation (0103).
      insert into public.profiles (id, display_name) values (new.id, 'New User') on conflict (id) do nothing;
  end;

  insert into public.tracker_settings (id) values (new.id) on conflict (id) do nothing;
  if new_bottle is not null then
    update public.tracker_settings set bottle_size_oz = new_bottle where id = new.id;
  end if;

  return new;
end;
$function$;
