-- Safety caps on recommended intake. Healthy kidneys clear only ~0.8-1.0 L of water per hour;
-- recommending far more than needed risks dilutional hyponatremia.
--   * Base goal: 16-160 oz.
--   * Alcohol offset: 8 oz per drink, at most 4 drinks (32 oz) per day.
--   * All adjustments combined: at most +48 oz, and base + adjustments never above 192 oz (~5.7 L,
--     ~0.36 L per waking hour, well under the kidneys' hourly limit).

update public.tracker_settings set daily_goal_oz = 160 where daily_goal_oz > 160;
alter table public.tracker_settings drop constraint if exists tracker_settings_goal_safe;
alter table public.tracker_settings add constraint tracker_settings_goal_safe check (daily_goal_oz between 16 and 160);

create or replace function public.cap_goal_adjustment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base numeric; others numeric; alc numeric; room numeric; asked numeric := new.oz;
begin
  if coalesce((new.detail->>'dismissed')::boolean, false) or new.oz <= 0 then return new; end if;
  -- Serialise per user/day so concurrent inserts can't both squeeze under the cap.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text || new.local_day::text));
  select coalesce(daily_goal_oz, 64) into base from tracker_settings where id = new.user_id;
  base := coalesce(base, 64);
  select coalesce(sum(oz), 0),
         coalesce(sum(oz) filter (where kind = 'alcohol'), 0)
    into others, alc
    from daily_adjustments
   where user_id = new.user_id and local_day = new.local_day and id is distinct from new.id
     and not coalesce((detail->>'dismissed')::boolean, false);
  if new.kind = 'alcohol' then
    new.oz := least(new.oz, greatest(0, 32 - alc));
    if new.oz <= 0 then
      raise exception 'Tally offsets up to 4 drinks a day. More water won''t cancel out more alcohol, so pace yourself and add electrolytes.' using errcode = 'P0001';
    end if;
  end if;
  room := greatest(0, least(48, 192 - base) - others);
  new.oz := least(new.oz, room);
  if new.oz <= 0 and new.kind = 'alcohol' then
    raise exception 'Today''s goal is already at the safe maximum. Drinking far more than that isn''t healthy.' using errcode = 'P0001';
  end if;
  if new.oz < asked then new.detail := coalesce(new.detail, '{}'::jsonb) || jsonb_build_object('capped', true); end if;
  return new;
end;
$$;
drop trigger if exists cap_goal_adjustment on public.daily_adjustments;
create trigger cap_goal_adjustment before insert or update of oz, detail on public.daily_adjustments
  for each row execute function public.cap_goal_adjustment();

-- Alcohol: 1-4 drinks at a time; report the oz actually applied after capping.
create or replace function public.add_goal_adjustment(p_kind text, p_value numeric, p_detail jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d date := public.tally_today();
  v_oz numeric;
  v_detail jsonb := coalesce(p_detail, '{}'::jsonb);
  row_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind = 'heat' then
    v_oz := case when p_value >= 100 then 24 when p_value >= 90 then 16 when p_value >= 80 then 8 else 0 end;
    v_detail := jsonb_build_object('high_f', round(p_value));
    insert into daily_adjustments (user_id, local_day, kind, oz, detail) values (uid, d, 'heat', v_oz, v_detail)
    on conflict (user_id, local_day) where kind = 'heat' do update set oz = excluded.oz, detail = excluded.detail, created_at = now()
    returning id, oz into row_id, v_oz;
  elsif p_kind = 'workout' then
    return jsonb_build_object('ok', false, 'error', 'Workouts sync from your connected wearable.');
  elsif p_kind = 'alcohol' then
    if p_value is null or p_value < 1 or p_value > 4 then return jsonb_build_object('ok', false, 'error', 'Log 1 to 4 drinks.'); end if;
    begin
      insert into daily_adjustments (user_id, local_day, kind, oz, detail)
      values (uid, d, 'alcohol', round(p_value) * 8, jsonb_build_object('drinks', round(p_value)))
      returning id, oz into row_id, v_oz;
    exception when sqlstate 'P0001' then
      return jsonb_build_object('ok', false, 'error', sqlerrm);
    end;
  else
    return jsonb_build_object('ok', false, 'error', 'Unknown adjustment.');
  end if;
  return jsonb_build_object('ok', true, 'id', row_id, 'oz', v_oz);
end;
$$;

-- Bring today's existing goals within the caps.
with ranked as (
  select a.id, a.oz, s.daily_goal_oz as base,
         sum(a.oz) over (partition by a.user_id, a.local_day order by a.created_at, a.id) as run
    from daily_adjustments a join tracker_settings s on s.id = a.user_id
   where a.local_day >= current_date - 1 and not coalesce((a.detail->>'dismissed')::boolean, false)
)
update daily_adjustments a set oz = greatest(0, least(r.oz, least(48, 192 - r.base) - (r.run - r.oz)))
  from ranked r where a.id = r.id and r.run > least(48, 192 - r.base);
