-- Edit the amount of a manual log. Edits go through this RPC only; the direct UPDATE policy is removed
-- (it let clients rewrite created_at/amount and skip the insert-time guards). Offline sync uses
-- INSERT ... ON CONFLICT DO NOTHING, which doesn't need UPDATE.
drop policy if exists water_entries_update_own on public.water_entries;
revoke update on public.water_entries from authenticated;

create or replace function public.update_entry_amount(p_entry_id uuid, p_volume_oz numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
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
         volume_oz = case when coalesce(e.drink_type, 'water') = 'water' then volume_oz else v end
   where id = e.id;
  return jsonb_build_object('ok', true, 'amount_oz', amt, 'volume_oz', v);
end;
$$;
revoke all on function public.update_entry_amount(uuid, numeric) from public, anon;
grant execute on function public.update_entry_amount(uuid, numeric) to authenticated;
