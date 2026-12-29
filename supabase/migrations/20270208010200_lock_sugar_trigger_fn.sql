-- The sugar trigger function is only for the trigger; don't expose it through the API.
revoke execute on function public.water_entries_sugar_refresh() from public, anon, authenticated;
revoke execute on function public.typical_sugar_per_oz(text) from anon;
