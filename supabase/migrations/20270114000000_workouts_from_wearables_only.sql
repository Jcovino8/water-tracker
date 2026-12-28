-- Workout goal adjustments come only from a connected wearable (WHOOP, Apple Health, …).
-- Manual workout entries are no longer accepted.
create or replace function public.block_manual_workouts()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind = 'workout' and coalesce(new.source, 'manual') = 'manual' then
    raise exception 'Workouts sync from your connected wearable.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists block_manual_workouts on public.daily_adjustments;
create trigger block_manual_workouts before insert or update of kind, source on public.daily_adjustments
  for each row execute function public.block_manual_workouts();

-- Clear manually-entered workouts from today onward (history is kept).
delete from public.daily_adjustments where kind = 'workout' and source = 'manual' and local_day >= current_date - 1;
