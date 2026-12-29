-- Editing a logged amount scales its sugar, caffeine and sodium to match.
CREATE OR REPLACE FUNCTION public.update_entry_amount(p_entry_id uuid, p_volume_oz numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); e water_entries; v numeric := round(p_volume_oz, 1); amt numeric;
begin
  if uid is null then raise exception 'Sign in again.' using errcode = '28000'; end if;
  select * into e from water_entries where id = p_entry_id and user_id = uid;
  if not found then raise exception 'That log was not found.'; end if;
  if e.source <> 'manual' then raise exception 'Bottle taps log a full bottle and can''t be edited. Delete it instead.'; end if;
  if e.created_at < now() - interval '72 hours' then raise exception 'Logs older than 3 days can''t be edited.'; end if;
  if v is null or v <= 0 or v > 128 then raise exception 'Enter an amount between 0.1 and 128 oz.'; end if;
  amt := case when coalesce(e.drink_type, 'water') = 'water' then v else round(v * drink_factor(e.drink_type), 1) end;
  update water_entries
     set amount_oz = amt,
         volume_oz = case when coalesce(e.drink_type, 'water') = 'water' then volume_oz else v end,
         -- Nutrition from the drink database scales with the amount (keeps the sugar goal bump right).
         sugar_g = least(500, round(e.sugar_g * v / nullif(coalesce(e.volume_oz, e.amount_oz), 0), 1)),
         caffeine_mg = least(2000, round(e.caffeine_mg * v / nullif(coalesce(e.volume_oz, e.amount_oz), 0), 1)),
         sodium_mg = least(10000, round(e.sodium_mg * v / nullif(coalesce(e.volume_oz, e.amount_oz), 0), 1))
   where id = e.id;
  return jsonb_build_object('ok', true, 'amount_oz', amt, 'volume_oz', v);
end;
$function$
;
