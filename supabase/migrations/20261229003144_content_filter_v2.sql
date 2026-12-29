-- Recovered from production (supabase_migrations.schema_migrations version 20261229003144) for issue 0080a.
-- It was applied live without a matching file in the repo. Kept verbatim.
create or replace function public.mask_objectionable(t text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare w text; out text := t;
begin
  if t is null then return t; end if;
  -- Unambiguous stems: mask the whole word they start.
  foreach w in array array['fuck','shit','cunt','nigger','nigga','faggot','whore','slut','asshole','bitch','pussy','tranny','kike','motherfuck']
  loop out := regexp_replace(out, '(?i)\m' || w || '\w*', repeat('*', length(w)), 'g'); end loop;
  -- Ambiguous words: whole word plus known suffixes only (keeps spicy, Dickens, rapeseed, retardant).
  foreach w in array array['spics?','fags?','dick(s|head|heads)?','rap(e|es|ed|ist|ists)','retard(s|ed)?','chinks?']
  loop out := regexp_replace(out, '(?i)\m' || w || '\M', '****', 'g'); end loop;
  return out;
end $$;

create or replace function public.has_objectionable(t text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select t is not null and t ~* '(fuck|shit|cunt|nigg|faggot|whore|slut|asshole|bitch|pussy|tranny|kike|rapist|retard)';
$$;

create or replace function public.social_groups_filter() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.name := mask_objectionable(new.name); new.description := mask_objectionable(new.description); return new; end $$;
drop trigger if exists social_groups_filter on public.social_groups;
create trigger social_groups_filter before insert or update of name, description on public.social_groups for each row execute function public.social_groups_filter();
create or replace function public.challenges_filter() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.name := mask_objectionable(new.name); return new; end $$;
drop trigger if exists challenges_filter on public.challenges;
create trigger challenges_filter before insert or update of name on public.challenges for each row execute function public.challenges_filter();

-- Usernames: offensive handles are dropped at sign-up and rejected on edit.
create or replace function public.profiles_filter() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.display_name := mask_objectionable(new.display_name);
  new.bio := mask_objectionable(new.bio);
  if has_objectionable(new.username) then
    if tg_op = 'INSERT' then new.username := null;
    elsif new.username is distinct from old.username then raise exception 'Pick a different username.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_filter on public.profiles;
create trigger profiles_filter before insert or update of display_name, bio, username on public.profiles for each row execute function public.profiles_filter();

update public.social_groups set name = mask_objectionable(name), description = mask_objectionable(description) where name is distinct from mask_objectionable(name) or description is distinct from mask_objectionable(description);
update public.challenges set name = mask_objectionable(name) where name is distinct from mask_objectionable(name);
