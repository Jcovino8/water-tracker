-- Electrolyte mix can only be added to plain water (not coffee, tea, sports drinks, etc.).
create or replace function public.electrolytes_water_only()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.addition_type = 'electrolyte_mix'
     and coalesce((select drink_type from water_entries where id = new.water_entry_id), 'water') <> 'water' then
    raise exception 'Electrolytes can only be added to water.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.electrolytes_water_only() from public, anon, authenticated;
drop trigger if exists electrolytes_water_only on public.water_entry_additions;
create trigger electrolytes_water_only before insert or update on public.water_entry_additions
  for each row execute function public.electrolytes_water_only();
