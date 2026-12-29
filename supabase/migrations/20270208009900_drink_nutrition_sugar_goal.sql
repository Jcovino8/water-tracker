-- Drink nutrition from the drink database (Open Food Facts) + a "sugar" goal bump.
-- Research: sugary drinks hydrate about like water at rest (Maughan 2016, Beverage Hydration Index),
-- but hypertonic, high-fructose soft drinks left people mildly dehydrated vs water in the heat
-- (Chapman 2019, Am J Physiol). So: a modest, capped bump, never a discount on the drink itself.
-- Additive only: new nullable columns, a new adjustment kind, a new trigger.

alter table public.water_entries
  add column if not exists sugar_g numeric check (sugar_g is null or (sugar_g >= 0 and sugar_g <= 500)),
  add column if not exists caffeine_mg numeric check (caffeine_mg is null or (caffeine_mg >= 0 and caffeine_mg <= 2000)),
  add column if not exists sodium_mg numeric check (sodium_mg is null or (sodium_mg >= 0 and sodium_mg <= 10000)),
  add column if not exists product_name text check (product_name is null or length(product_name) <= 120),
  add column if not exists product_code text check (product_code is null or length(product_code) <= 40);

alter table public.daily_adjustments drop constraint if exists daily_adjustments_kind_check;
alter table public.daily_adjustments add constraint daily_adjustments_kind_check
  check (kind in ('heat','workout','alcohol','recovery','catchup','caffeine','sugar'));

drop index if exists public.daily_adjustments_auto_once;
create unique index daily_adjustments_auto_once on public.daily_adjustments (user_id, local_day, kind)
  where kind in ('recovery','catchup','caffeine','sugar');

create or replace function public._upsert_auto_adjustment(p_uid uuid, p_day date, p_kind text, p_oz numeric, p_detail jsonb)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if exists (select 1 from daily_adjustments where user_id = p_uid and local_day = p_day and kind = p_kind
             and coalesce((detail->>'dismissed')::boolean, false)) then
    return;
  end if;
  if coalesce(p_oz, 0) <= 0 then
    delete from daily_adjustments where user_id = p_uid and local_day = p_day and kind = p_kind;
  else
    insert into daily_adjustments (user_id, local_day, kind, oz, detail, source)
    values (p_uid, p_day, p_kind, p_oz, p_detail, 'auto')
    on conflict (user_id, local_day, kind) where kind in ('recovery','catchup','caffeine','sugar')
    do update set oz = excluded.oz, detail = excluded.detail;
  end if;
end;
$function$;

create or replace function public.dismiss_adjustment(p_id uuid)
 returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  update daily_adjustments set oz = 0, detail = detail || '{"dismissed": true}'::jsonb
  where id = p_id and user_id = auth.uid() and local_day >= (now() at time zone public.user_tz(auth.uid()))::date and kind in ('recovery','catchup','caffeine','sugar');
  if found then return true; end if;
  -- Synced workouts: dismiss the same way so the next sync doesn't bring them back.
  update daily_adjustments set oz = 0, detail = detail || '{"dismissed": true}'::jsonb
  where id = p_id and user_id = auth.uid() and local_day >= (now() at time zone public.user_tz(auth.uid()))::date and external_id is not null;
  if found then return true; end if;
  delete from daily_adjustments where id = p_id and user_id = auth.uid() and local_day >= (now() at time zone public.user_tz(auth.uid()))::date;
  return found;
end;
$function$;

-- Typical sugar per fl oz when a generic drink type is logged without database nutrition.
create or replace function public.typical_sugar_per_oz(p_type text) returns numeric
 language sql immutable set search_path to 'public' as $$
  select case p_type when 'soda' then 3.25 when 'energy' then 3.2 when 'juice' then 2.7 when 'sports' then 1.7 else 0 end
$$;

-- Over 25 g of sugar from drinks in a day: +4 oz per extra 25 g, max 16 oz. Two 12 oz sodas (~78 g) -> +8 oz.
create or replace function public.refresh_sugar_adjustment(p_uid uuid, p_day date)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare g numeric; n int; v_oz numeric;
begin
  select coalesce(sum(coalesce(sugar_g, coalesce(volume_oz, amount_oz) * public.typical_sugar_per_oz(drink_type))), 0),
         count(*) filter (where coalesce(sugar_g, public.typical_sugar_per_oz(drink_type)) > 0)
    into g, n from water_entries where user_id = p_uid and local_day = p_day;
  v_oz := case when g > 25 then least(16, greatest(4, round((g - 25) / 25) * 4)) else 0 end;
  perform public._upsert_auto_adjustment(p_uid, p_day, 'sugar', v_oz, jsonb_build_object('sugar_g', round(g), 'drinks', n));
end;
$function$;
revoke execute on function public.refresh_sugar_adjustment(uuid, date) from public, anon, authenticated;

create or replace function public.water_entries_sugar_refresh() returns trigger
 language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_op in ('INSERT','UPDATE') then perform public.refresh_sugar_adjustment(new.user_id, new.local_day); end if;
  if tg_op in ('DELETE','UPDATE') and (tg_op = 'DELETE' or old.local_day is distinct from new.local_day) then
    perform public.refresh_sugar_adjustment(old.user_id, old.local_day);
  end if;
  return null;
end;
$function$;

drop trigger if exists water_entries_zz_sugar on public.water_entries;
create trigger water_entries_zz_sugar after insert or delete or update of amount_oz, volume_oz, sugar_g, drink_type, local_day
  on public.water_entries for each row execute function public.water_entries_sugar_refresh();
