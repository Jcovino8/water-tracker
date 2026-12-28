-- Saved bottles: several named bottles per user, one primary. The primary's size is mirrored into
-- tracker_settings.bottle_size_oz, which drives the Today quick-add button, NFC taps and pacing.

create table if not exists public.bottles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  size_oz numeric not null check (size_oz >= 4 and size_oz <= 128),
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists bottles_one_primary on public.bottles (user_id) where is_primary;
create index if not exists bottles_user on public.bottles (user_id, created_at);

alter table public.bottles enable row level security;
drop policy if exists bottles_select_own on public.bottles;
create policy bottles_select_own on public.bottles for select to authenticated using ((select auth.uid()) = user_id);
-- Writes only through the RPCs below.
revoke all on public.bottles from anon;
grant select on public.bottles to authenticated;

-- Seed: every existing user gets their current bottle as the primary.
insert into public.bottles (user_id, name, size_oz, is_primary)
select t.id, 'My bottle', t.bottle_size_oz, true from public.tracker_settings t
 where not exists (select 1 from public.bottles b where b.user_id = t.id);

-- New accounts: create the primary from the signup bottle size.
create or replace function public.tracker_settings_seed_bottle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from bottles where user_id = new.id) then
    insert into bottles (user_id, name, size_oz, is_primary) values (new.id, 'My bottle', new.bottle_size_oz, true);
  end if;
  return new;
end;
$$;
revoke all on function public.tracker_settings_seed_bottle() from public, anon, authenticated;
drop trigger if exists tracker_settings_seed_bottle on public.tracker_settings;
create trigger tracker_settings_seed_bottle after insert on public.tracker_settings
  for each row execute function public.tracker_settings_seed_bottle();

-- Legacy path: changing bottle_size_oz directly (pairing screen) resizes the primary bottle.
create or replace function public.tracker_settings_sync_primary()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.bottle_size_oz is distinct from old.bottle_size_oz then
    update bottles set size_oz = new.bottle_size_oz where user_id = new.id and is_primary and size_oz <> new.bottle_size_oz;
  end if;
  return new;
end;
$$;
revoke all on function public.tracker_settings_sync_primary() from public, anon, authenticated;
drop trigger if exists tracker_settings_sync_primary on public.tracker_settings;
create trigger tracker_settings_sync_primary after update of bottle_size_oz on public.tracker_settings
  for each row execute function public.tracker_settings_sync_primary();

create or replace function public._mirror_primary(uid uuid)
returns void language sql security definer set search_path = public as $$
  update tracker_settings t set bottle_size_oz = round(b.size_oz), updated_at = now()
    from bottles b where b.user_id = uid and b.is_primary and t.id = uid and t.bottle_size_oz <> round(b.size_oz);
$$;
revoke all on function public._mirror_primary(uuid) from public, anon, authenticated;

-- Create (p_id null) or edit a bottle. Max 10 per user.
create or replace function public.save_bottle(p_id uuid, p_name text, p_size numeric, p_primary boolean default false)
returns public.bottles language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r bottles; n text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in again.'; end if;
  if char_length(n) not between 1 and 40 then raise exception 'Give the bottle a name (up to 40 characters).'; end if;
  if p_size is null or p_size < 4 or p_size > 128 then raise exception 'Size must be between 4 and 128 oz.'; end if;
  if p_id is null then
    if (select count(*) from bottles where user_id = uid) >= 10 then raise exception 'You can save up to 10 bottles.'; end if;
    insert into bottles (user_id, name, size_oz, is_primary)
    values (uid, n, round(p_size), not exists (select 1 from bottles where user_id = uid and is_primary))
    returning * into r;
  else
    update bottles set name = n, size_oz = round(p_size) where id = p_id and user_id = uid returning * into r;
    if r.id is null then raise exception 'Bottle not found.'; end if;
  end if;
  if p_primary and not r.is_primary then
    update bottles set is_primary = false where user_id = uid and is_primary;
    update bottles set is_primary = true where id = r.id returning * into r;
  end if;
  perform _mirror_primary(uid);
  return r;
end;
$$;

create or replace function public.set_primary_bottle(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from bottles where id = p_id and user_id = uid) then raise exception 'Bottle not found.'; end if;
  update bottles set is_primary = false where user_id = uid and is_primary and id <> p_id;
  update bottles set is_primary = true where id = p_id;
  perform _mirror_primary(uid);
end;
$$;

-- Delete a bottle; the last one can't be removed. Deleting the primary promotes the oldest remaining.
create or replace function public.delete_bottle(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); was_primary boolean;
begin
  select is_primary into was_primary from bottles where id = p_id and user_id = uid;
  if not found then raise exception 'Bottle not found.'; end if;
  if (select count(*) from bottles where user_id = uid) <= 1 then raise exception 'Keep at least one bottle.'; end if;
  delete from bottles where id = p_id;
  if was_primary then
    update bottles set is_primary = true where id = (select id from bottles where user_id = uid order by created_at limit 1);
    perform _mirror_primary(uid);
  end if;
end;
$$;

revoke all on function public.save_bottle(uuid, text, numeric, boolean) from public, anon;
revoke all on function public.set_primary_bottle(uuid) from public, anon;
revoke all on function public.delete_bottle(uuid) from public, anon;
grant execute on function public.save_bottle(uuid, text, numeric, boolean) to authenticated;
grant execute on function public.set_primary_bottle(uuid) to authenticated;
grant execute on function public.delete_bottle(uuid) to authenticated;
