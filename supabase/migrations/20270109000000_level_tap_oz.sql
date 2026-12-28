-- Levels: only ounces logged by tapping a Tally tag earn points (manual entries don't, to keep it
-- honest). NFC entries can only be created server-side by the secure tap flow, so this is trustworthy.
create or replace function public.get_my_tap_oz()
returns numeric
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(round(sum(amount_oz), 1), 0)
  from water_entries
  where user_id = (select auth.uid()) and source = 'nfc';
$$;

revoke all on function public.get_my_tap_oz() from public, anon;
grant execute on function public.get_my_tap_oz() to authenticated;
