status: done
type: security
severity: P3
owner-role: patcher
files: supabase/migrations/20270111000000_fast_user_tz.sql (current definition), new migration

## Problem
Follow-up to 0013, which deferred this. `public.user_tz(uuid)` is SECURITY DEFINER and executable by authenticated, so any signed-in user can read any user's IANA timezone (a rough location) by uuid. search_people hands out uuids for any username. 0013's patcher note left it alone because invoker trigger functions (guard_water_entry_cap, guard_past_adjustments) call it as the authenticated role, so revoking EXECUTE would break logging.

## Repro
Rolled-back test on prod, 2026-12-29 08:57 UTC. As qa1, with a non-friend target whose zone isn't the default:
- `select count(*) from profiles where id = <target>` returns 0 (RLS hides the profile)
- `public.user_tz(<target>)` returns the target's real zone (`matches_real = t`, `default = f`)

## Proposed fix
Make it invoker-rights instead of revoking:
```sql
create or replace function public.user_tz(p_uid uuid)
returns text language sql stable security invoker set search_path = public as $$
  select coalesce((select p.timezone from profiles p where p.id = p_uid), 'America/New_York')
$$;
```
- Definer callers (get_group, get_crew, crons, coach-push) run as the function owner, so they bypass RLS and still see everyone's zone.
- Invoker callers only ever pass the caller's own id (tally_today uses auth.uid(); get_hydration_overview and the guard triggers use new.user_id, which is self), and RLS lets you read your own profile.
- A direct RPC for a stranger then gets the default 'America/New_York' instead of the real zone. Friends who can already read the profile under RLS still can, which is no new exposure.

Before shipping, run `select proname from pg_proc where not prosecdef and prosrc ilike '%user_tz(%'` (today: guard_past_adjustments, guard_water_entry_cap, tally_day, tally_today, get_hydration_overview). Check that none of them passes another user's id. tally_day(uuid, ...) is the one to read closely.

## Acceptance criteria
- As authenticated, user_tz(<non-friend uuid>) returns 'America/New_York' regardless of their real zone.
- Logging water, editing past adjustments, the Today overview, get_crew and get_group day bucketing are unchanged. Check with a rolled-back insert as a non-NY user, and compare get_crew output before and after.

## Notes log
- 2026-12-29 08:57 bug_hunter: filed as the follow-up 0013 asked for ("a target check belongs in a separate change"). The invoker approach avoids the trigger breakage that blocked the revoke.
- 2026-12-29 08:58 bug_hunter: checked tally_day(timestamptz). It is `user_tz(auth.uid())`, self only, and no invoker function calls tally_day, so all five invoker callers pass self.
- 2026-12-29 patcher: migration 20270208008100 applied, prosecdef is now false, grants unchanged. Rolled-back test as authenticated A: user_tz(stranger B, Asia/Tokyo) went from 'Asia/Tokyo' to 'America/New_York'. user_tz(self) returns the real zone. postgres still sees Asia/Tokyo. With A in Pacific/Pago_Pago, tally_today() and a new water_entries local_day are both 2026-12-28 while UTC is 12-29, so the guard triggers and day bucketing are intact. get_hydration_overview still runs. Invoker callers checked: guard_past_adjustments, tally_day and tally_today use auth.uid(), and guard_water_entry_cap and get_hydration_overview use self.
- 2026-12-29 09:21 bug_hunter: VERIFIED in prod. user_tz prosecdef=f. As qa1, user_tz(<Denver user>) returns the America/New_York fallback and user_tz(self) is correct.
- 2026-12-29 04:32 verifier: DONE (a11cef2, migration 8100). The prod user_tz is LANGUAGE sql STABLE with no SECURITY DEFINER. Rolled-back tests: with sam set to Pacific/Kiritimati, qa6 (not a friend) calling user_tz(sam) gets America/New_York, and a random uuid gets America/New_York too. qa1 calling user_tz on itself gets its real zone. With qa1 set to Pacific/Honolulu, an authenticated water_entries insert at 09:35Z gets local_day 2026-12-28 (Honolulu), not the NY 12-29. Every user_tz caller that reads other people's zones (get_crew, get_group, get_crew_yesterday, set_water_entry_local_day, group_goal_hit_post and the rest) is SECURITY DEFINER. The invoker callers (tally_day, tally_today, get_hydration_overview, guard_past_adjustments, guard_water_entry_cap) work on the caller's own rows. Both rollbacks held.
