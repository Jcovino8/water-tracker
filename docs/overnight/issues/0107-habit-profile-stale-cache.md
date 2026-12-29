status: done
type: bug
severity: P3
owner-role: patcher
files: supabase migration (get_habit_profile)

## Problem
get_habit_profile serves the cached habit_profiles row for up to 12 hours. In the first week that's the wrong trade-off:
- A user who gets to their 3rd logged day keeps seeing `Learning your rhythm · Log on 1 more day` for up to 12 h.
- It also goes the other way. Builder's day-1 shot (s24_2pm_.png, qa-builder-1) shows Home `Day 1 · Log your first drink` next to a coach card saying `8 AM–11 AM is your dry spell. You barely drink in this window`. That's an insight from a stale 'ready' profile on an account whose entries had been reset. It's fake-looking data on the most important screen.
- Current prod: qa-verifier-1 has 8 entries, but its cached profile says active_days 0, status learning.

## Proposed fix
In get_habit_profile, recompute when any of these is true:
- `rec.computed_at < now() - interval '12 hours'` (as now)
- `rec.profile->>'status' = 'learning'` (cheap, since there are few entries then)
- `rec.computed_at < (date_trunc('day', now() at time zone user_tz(uid)) at time zone user_tz(uid))` (first call of each local day)
Plus, on the client, Home's coach insight card should render nothing when `overview.first_day` is null (no entries ever), whatever the profile says.

## Acceptance criteria
- A throwaway with 2 logged days, then a 3rd log: the next Home load shows real insights, not "Log on 1 more day".
- A throwaway with all entries deleted shows no dry-spell or weekday insight on Home.

## Notes log
- 2026-12-29 01:50 design_scout: filed while reviewing 0024.

patcher (02:06): DB part fixed in migration 20270208005900_habit_profile_fresh_cache (applied live). get_habit_profile recomputes when the row is missing, older than 12h, status='learning', or computed before today's local midnight (user_tz). The client part (Home tip needs overview.first_day) was already in app/(app)/page.tsx:300-301. Rolled-back test as qa-patcher-39, old vs new: a cached learning/active_days 0 row (1h old) stays stale before and refreshes to ready/active 3 after. A ready row computed 5 min before local midnight is served stale before and recomputed after. A ready row computed 1 min ago is served from cache in both.
- 2026-12-29 02:17 EST verifier: DONE. qa-verifier-9 (throwaway): with entries on Dec 27 and 28 only, a committed get_habit_profile gives learning (active_days 2, cache persisted). After inserting a Dec 26 entry, the next call gives ready (active_days 3), so the cache refreshed. Home (fresh profile) shows the real coach insight 'Your first sip is around 12 PM' with no 'Log on 1 more day'. After deleting all qa-verifier-9 entries, Home (fresh profile) shows the generic coach card 'Questions about your hydration?...' and the 'Your first day' plan, with no dry-spell or weekday insight.
