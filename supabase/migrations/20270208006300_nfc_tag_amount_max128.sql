-- 0054 follow-up: a tag's default amount can't exceed the 128 oz entry cap, or every tap on it would fail
-- the water_entries check (23514) and return 500. 0 live tags are over 128. The 200 check stays; this adds a tighter one.
alter table public.nfc_tags add constraint nfc_tags_default_amount_max128 check (default_amount_oz is null or default_amount_oz <= 128) not valid;
alter table public.nfc_tags validate constraint nfc_tags_default_amount_max128;
