-- Attach (or remove) electrolytes on any of your own logs after the fact, including bottle taps.
-- Tap entries themselves stay server-written; only the addition row is touched.

-- One electrolyte addition per entry.
delete from public.water_entry_additions a using public.water_entry_additions b
where a.water_entry_id = b.water_entry_id and a.addition_type = b.addition_type and a.created_at > b.created_at;
create unique index if not exists water_entry_additions_one_per_type on public.water_entry_additions (water_entry_id, addition_type);

-- Additions may only point at your own entries.
drop policy if exists water_entry_additions_insert_own on public.water_entry_additions;
create policy water_entry_additions_insert_own on public.water_entry_additions
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.water_entries e where e.id = water_entry_id and e.user_id = (select auth.uid())));

create or replace function public.set_entry_electrolytes(p_entry_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from water_entries where id = p_entry_id and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'That log was not found.');
  end if;
  if p_on then
    insert into water_entry_additions (water_entry_id, user_id, addition_name, addition_type, serving_count)
    values (p_entry_id, uid, 'Electrolytes', 'electrolyte_mix', 1)
    on conflict (water_entry_id, addition_type) do nothing;
  else
    delete from water_entry_additions where water_entry_id = p_entry_id and user_id = uid and addition_type = 'electrolyte_mix';
  end if;
  return jsonb_build_object('ok', true, 'on', p_on);
end;
$$;
revoke all on function public.set_entry_electrolytes(uuid, boolean) from public, anon;
grant execute on function public.set_entry_electrolytes(uuid, boolean) to authenticated;
