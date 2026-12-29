-- Birthday: private to its owner (profiles RLS is own-row only; no friend-facing function returns it) and used to size the goal.
alter table public.profiles add column if not exists birth_date date;

create or replace function public.validate_birth_date() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  if new.birth_date is null then return new; end if;
  -- One day of slack for time zones ahead of UTC.
  if new.birth_date < date '1900-01-01' or new.birth_date > current_date + 1 then
    raise exception 'Enter a valid birthday.' using errcode = 'P0001';
  end if;
  if new.birth_date > ((current_date + 1) - interval '13 years')::date then
    raise exception 'You need to be 13 or older to use Fathom.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.validate_birth_date() from public, anon, authenticated;
drop trigger if exists validate_birth_date on public.profiles;
create trigger validate_birth_date before insert or update of birth_date on public.profiles
  for each row execute function public.validate_birth_date();

-- Mirrors defaultGoalOz in lib/tally.ts. National Academies beverage amounts by age: boys 14-18 88 oz (2.6 L), girls 14-18 61 oz
-- (1.8 L), 13-year-olds 61 and 54 oz (1.8 and 1.6 L). Everyone 19+ keeps the adult amount: the guidance deliberately
-- doesn't lower it for older adults, because thirst gets less reliable with age.
create or replace function public.default_goal_oz(p_gender text, p_height numeric, p_weight numeric, p_birth date)
returns integer language sql stable set search_path to 'public', 'pg_temp' as $$
  with a as (select case when p_birth is null then 99 else extract(year from age(current_date, p_birth))::int end as yrs),
  r as (
    select case when yrs < 14 then case p_gender when 'male' then 61 when 'female' then 54 else 58 end
                else case p_gender when 'male' then 88 when 'female' then 61 else 75 end end as base,
           case when yrs < 14 then 61 else case p_gender when 'male' then 68 when 'female' then 64 else 66 end end as rh,
           case when yrs < 14 then 100 else case p_gender when 'male' then 134 when 'female' then 119 else 127 end end as rw
    from a
  )
  select case when (select yrs from a) >= 19 then public.default_goal_oz(p_gender, p_height, p_weight)
    else (select (round(base * least(1.25, greatest(0.8, sqrt(
            (case when p_height between 36 and 107 then p_height else rh end)
          * (case when p_weight between 60 and 700 then p_weight else rw end) / (rh * rw)::numeric
         ))) / 5) * 5)::int from r) end;
$$;
revoke execute on function public.default_goal_oz(text, numeric, numeric, date) from public, anon;
grant execute on function public.default_goal_oz(text, numeric, numeric, date) to authenticated, service_role;

create or replace function public.tracker_settings_default_goal() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.daily_goal_oz is null then
    select public.default_goal_oz(gender, height_inches, weight_lbs, birth_date) into new.daily_goal_oz from profiles where id = new.id;
    new.daily_goal_oz := coalesce(new.daily_goal_oz, 90);
  end if;
  return new;
end;
$$;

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
  new_birth date;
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
    new_username := public.generate_username(new_display_name, new.id); -- never the email (privacy, 0074)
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

  -- Under 13 is stopped in the app; never store such a date if one gets here.
  begin
    new_birth := (meta->>'birth_date')::date;
    if new_birth < date '1900-01-01' or new_birth > (current_date - interval '13 years')::date then new_birth := null; end if;
  exception when others then new_birth := null;
  end;

  begin
    new_bottle := round((meta->>'bottle_size_oz')::numeric);
    if new_bottle not between 4 and 128 then new_bottle := null; end if;
  exception when others then new_bottle := null;
  end;

  begin
    insert into public.profiles (id, username, display_name, gender, height_inches, weight_lbs, birth_date)
    values (new.id, new_username, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight, new_birth)
    on conflict (id) do nothing;
  exception
    when unique_violation then
      insert into public.profiles (id, display_name, gender, height_inches, weight_lbs, birth_date)
      values (new.id, coalesce(new_display_name, 'New User'), new_gender, new_height, new_weight, new_birth)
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
