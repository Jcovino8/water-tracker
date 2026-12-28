-- Reliable sign-up: never block account creation on profile data, keep all
-- sign-up fields, and let the client check username availability up front.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  new_username text := lower(nullif(trim(meta->>'username'), ''));
  new_display_name text := nullif(trim(coalesce(meta->>'display_name', meta->>'full_name', '')), '');
  new_gender text := meta->>'gender';
  new_height numeric;
  new_weight numeric;
begin
  -- Invalid or already-taken usernames become NULL so sign-up still succeeds;
  -- the user can pick one later from their profile.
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
    insert into public.profiles (id, username, display_name, gender, height_inches, weight_lbs)
    values (new.id, new_username, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight)
    on conflict (id) do nothing;
  exception when unique_violation then
    -- Lost a race for the username: create the profile without it.
    insert into public.profiles (id, display_name, gender, height_inches, weight_lbs)
    values (new.id, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight)
    on conflict (id) do nothing;
  end;

  insert into public.tracker_settings (id)
  values (new.id)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Lets the sign-up form check a username without exposing other profiles.
create or replace function public.is_username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(trim(candidate)) ~ '^[a-z0-9_]{3,24}$'
    and not exists (select 1 from public.profiles where username = lower(trim(candidate)));
$$;

revoke all on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;
