-- 0074: every Apple/Google sign-in (and any colliding or reserved requested username) left profiles.username null,
-- so the UI showed a bare "@" and friends couldn't add the person by username.
-- generate_username(base, uid) returns a free, valid, non-reserved, non-objectionable username.
-- handle_new_user body copied from live (20270208003800 version); only the username block changes.

create or replace function public.generate_username(p_base text, p_uid uuid)
 returns text
 language plpgsql
 volatile
 set search_path to 'public', 'pg_temp'
as $function$
declare
  base text := left(regexp_replace(lower(coalesce(p_base, '')), '[^a-z0-9]+', '', 'g'), 18);
  cand text;
begin
  if char_length(base) < 3 or public.is_reserved_username(base) or public.has_objectionable(base) then base := 'hydrator'; end if;
  for i in 1..10 loop
    cand := base || (100 + floor(random() * (case when i <= 5 then 900 else 9900 end)))::int::text;
    if not public.is_reserved_username(cand)
       and not exists (select 1 from public.profiles where username = cand) then
      return cand;
    end if;
  end loop;
  return 'u' || left(replace(p_uid::text, '-', ''), 12);
end $function$;

revoke execute on function public.generate_username(text, uuid) from public, anon, authenticated;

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
    or public.is_reserved_username(new_username)
    or public.has_objectionable(new_username)
  ) then
    new_username := null;
  end if;
  -- OAuth sign-ins carry no username, and generated ones can collide: always end up with one (0074).
  if new_username is null then
    new_username := public.generate_username(coalesce(new_display_name, split_part(coalesce(new.email, ''), '@', 1)), new.id);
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


-- Backfill profiles that have no username yet.
update public.profiles p
   set username = public.generate_username(coalesce(nullif(p.display_name, 'New User'), split_part(coalesce(u.email, ''), '@', 1)), p.id)
  from auth.users u
 where u.id = p.id and p.username is null;
