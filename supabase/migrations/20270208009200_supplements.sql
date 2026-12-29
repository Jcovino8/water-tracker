-- Supplements: creatine plus other daily mix-ins (greens, reds, ...). Each is one addition type, once per day.
alter table public.water_entry_additions drop constraint if exists water_entry_additions_type_check;
alter table public.water_entry_additions add constraint water_entry_additions_type_check check (addition_type = any (array[
  'electrolyte_mix','creatine','greens','reds','collagen','fiber','magnesium','vitamin_c','pre_workout','protein'
]));

alter table public.tracker_settings add column if not exists supplements text[] not null default '{}';
update public.tracker_settings set supplements = array['creatine'] where takes_creatine and supplements = '{}';

create or replace function public.supplement_label(p_key text) returns text language sql immutable as $$
  select case p_key when 'creatine' then 'Creatine' when 'greens' then 'Greens' when 'reds' then 'Reds'
    when 'collagen' then 'Collagen' when 'fiber' then 'Fiber' when 'magnesium' then 'Magnesium'
    when 'vitamin_c' then 'Vitamin C' when 'pre_workout' then 'Pre-workout' when 'protein' then 'Protein' end
$$;

create or replace function public.set_my_supplements(p_keys text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); k text[];
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select coalesce(array_agg(distinct x), '{}') into k from unnest(coalesce(p_keys, '{}')) x where public.supplement_label(x) is not null;
  update tracker_settings set supplements = k, takes_creatine = ('creatine' = any(k)) where id = uid;
  return k;
end $$;

create or replace function public.set_entry_supplement(p_entry_id uuid, p_key text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lbl text := public.supplement_label(p_key);
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if lbl is null then return jsonb_build_object('ok', false, 'error', 'Unknown supplement.'); end if;
  if not exists (select 1 from water_entries where id = p_entry_id and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'That log was not found.');
  end if;
  if p_on then
    -- One dose a day: adding it to this log moves it off any other log that day.
    delete from water_entry_additions a using water_entries e
     where a.water_entry_id = e.id and a.user_id = uid and a.addition_type = p_key and e.id <> p_entry_id
       and (e.created_at at time zone public.user_tz(uid))::date = (select (created_at at time zone public.user_tz(uid))::date from water_entries where id = p_entry_id);
    insert into water_entry_additions (water_entry_id, user_id, addition_name, addition_type, serving_count)
    values (p_entry_id, uid, lbl, p_key, 1) on conflict (water_entry_id, addition_type) do nothing;
  else
    delete from water_entry_additions where water_entry_id = p_entry_id and user_id = uid and addition_type = p_key;
  end if;
  return jsonb_build_object('ok', true, 'on', p_on);
end $$;

create or replace function public.get_supplements_today() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct a.addition_type), '{}') from water_entry_additions a join water_entries e on e.id = a.water_entry_id
   where a.user_id = auth.uid() and a.addition_type <> 'electrolyte_mix'
     and (e.created_at at time zone public.user_tz(auth.uid()))::date = (now() at time zone public.user_tz(auth.uid()))::date
$$;

revoke all on function public.set_my_supplements(text[]), public.set_entry_supplement(uuid, text, boolean), public.get_supplements_today() from public, anon;
grant execute on function public.set_my_supplements(text[]), public.set_entry_supplement(uuid, text, boolean), public.get_supplements_today() to authenticated;
