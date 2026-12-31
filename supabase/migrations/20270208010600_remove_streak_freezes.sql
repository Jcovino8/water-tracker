-- Streak freezes are gone: a missed day ends a streak.
-- Nothing new is earned or used from here on. Days already covered by a freeze keep counting toward the streak they
-- saved (the overview still reads streak_freezes), so nobody's current streak drops when this is applied.

-- The first drink of the day no longer spends freezes.
drop trigger if exists water_entries_zz_streak_freeze on public.water_entries;
drop function if exists public.streak_freeze_on_first_entry();

-- Kept as a no-op because app versions that are still open call it.
create or replace function public.apply_streak_freeze()
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select jsonb_build_object('applied', false, 'reason', 'removed') $$;

drop function if exists public._streak_freeze_catchup(uuid);

-- The overview still calls this for freezes_banked, which older app versions show. Always none.
create or replace function public.streak_freeze_state(p_uid uuid, p_through date)
returns table (run_goal_days int, banked int)
language sql
stable
security definer
set search_path = public
as $$ select 0, 0 $$;
