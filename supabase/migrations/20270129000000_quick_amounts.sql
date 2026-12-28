-- User-editable ounce bar on the Log screen. NULL = default presets.
alter table public.tracker_settings add column if not exists quick_amounts numeric[];
alter table public.tracker_settings drop constraint if exists tracker_settings_quick_amounts_check;
alter table public.tracker_settings add constraint tracker_settings_quick_amounts_check check (
  quick_amounts is null or (
    cardinality(quick_amounts) <= 16
    and 1 <= all (quick_amounts) and 128 >= all (quick_amounts)
  ));
-- Carry over amounts saved under the old Favorites feature.
update public.tracker_settings t set quick_amounts = (
  select array_agg(distinct v order by v) from (
    select unnest(array[8, 12, 16.9, 20, 32]::numeric[]) v
    union select round((f->>'amountOz')::numeric, 1) from jsonb_array_elements(t.favorite_drinks) f
     where (f->>'amountOz')::numeric between 1 and 128
  ) s)
 where jsonb_typeof(t.favorite_drinks) = 'array' and jsonb_array_length(t.favorite_drinks) > 0;
