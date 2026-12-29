-- Issue 0057: a deactivated tag kept its chip_uid in a unique index, so the same physical chip could never be
-- paired again. Only active tags need a unique chip. Also cap active tags per user.
create unique index if not exists nfc_tags_chip_uid_active_key
  on public.nfc_tags (chip_uid) where chip_uid is not null and is_active;
drop index if exists public.nfc_tags_chip_uid_key;

create or replace function public.nfc_tags_cap_active()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    perform pg_advisory_xact_lock(hashtextextended('nfc_tags:' || new.user_id::text, 0));
    if (select count(*) from nfc_tags where user_id = new.user_id and is_active and id <> new.id) >= 20 then
      raise exception 'You can pair up to 20 bottles.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists nfc_tags_cap_active on public.nfc_tags;
create trigger nfc_tags_cap_active before insert or update of is_active on public.nfc_tags
  for each row execute function public.nfc_tags_cap_active();
