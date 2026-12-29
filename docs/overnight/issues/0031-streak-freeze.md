status: done
type: feature
severity: P2
owner-role: builder
files: supabase/migrations/<new>_streak_freezes.sql, lib/tally.ts, app/(app)/page.tsx, app/(app)/trends/page.tsx, supabase/functions/coach-chat/index.ts (read-only use)

## Problem
One missed day wipes a long streak (demo: 21 days). Duolingo found streak freezes materially reduce churn after a break; Apple Fitness added rest days / pause rings in 2025 for the same reason. Fathom has no forgiveness mechanism, so a single travel day ends the habit loop.

## Spec (keep it automatic, zero taps)
- Earn: 1 freeze for every 7 consecutive goal days, bank max 2. Shown, never purchased.
- Use: automatic. If yesterday's goal was missed and the user has a banked freeze and a current streak >= 3, yesterday is counted as "frozen" (keeps the streak, does NOT count as a goal day and does not increment streak length).
- DB (additive only):
  - table `public.streak_freezes(user_id uuid references auth.users on delete cascade, day date, created_at timestamptz default now(), primary key(user_id, day))` with RLS select own rows only; inserts only via security definer function.
  - function `public.apply_streak_freeze()` (security definer, auth.uid()) called by the client on Home load: computes banked = floor(longest run length ending at or before yesterday... simpler: earned = floor(goal days in current run / 7) capped, minus freezes used in current run, max 2); inserts yesterday if eligible. Idempotent.
  - In the streak calculation (`runs` CTE in get_hydration_overview_for, migration 20270102000000), treat a frozen day as bridging the run (met = true for run continuity) but exclude it from goal_days. Add `freezes_banked int` and `frozen_days date[]` (last 30) to the returned JSON. New keys only; existing keys keep meaning so main stays compatible.
  - Save migration file; apply via supabase_apply_migration. Test on a throwaway account by inserting entries for past days.
- UI:
  - Streak tile sub when banked > 0 and not at risk: `{n} freeze{s} saved`.
  - Home toast on the day a freeze was applied (once): `Streak freeze used for yesterday. {streak} days and counting.`
  - Trends week chart: frozen day bar shows a light ice-blue outline bar (`rgba(147,197,253,0.6)` dashed) and tooltip label `Frozen`.
  - Coach context gets "Freezes banked: n" (coach-chat edge function, additive line; deploy with verify_jwt:false as existing).
- Copy elsewhere: Achievements unchanged (freezes don't count toward streak achievements' goal days, only continuity).

## Acceptance criteria
- Throwaway account with 8 goal days then 1 miss: next day Home shows streak 8 (not 0), toast once, freezes banked 0.
- Second miss without a banked freeze breaks the streak as today.
- Demo account: still shows its real streak; no change to existing JSON keys; main build unaffected.
- Migration file committed; RLS verified (other users can't read your freezes).

## Notes log
- 2026-12-29 00:10 design_scout: filed. Production DB: additive only; get verifier to check the overview function diff carefully.
- 2026-12-29 01:50 builder: migration 20270208004000_streak_freezes.sql is APPLIED live. It adds the streak_freezes table (RLS select own; insert/update/delete revoked from anon and authenticated), streak_freeze_state(uid, through) (security definer, self only, replays the run forward: +1 per 7 goal days, cap 2, a freeze spends 1) and apply_streak_freeze() (idempotent, applied=true only on insert). get_hydration_overview and get_hydration_overview_for now bridge runs with frozen days, with len counting goal days only, plus the new keys freezes_banked and frozen_days. Existing keys are md5-identical before and after for demo and sam (overview minus the new keys, and _for). The client applies once per app open before the overview, shows a one-time toast, the Streak tile reads "{n} freezes saved", and the Trends bar is an ice-blue dashed outline with "· Frozen" on hover. coach-chat v23 deployed (verify_jwt false) with a "Freezes banked" context line; the live reply on qa reads "You don't have any freezes saved... Dec 28... frozen day... streak stays at 8 days". QA: 8 goal days then a miss gives streak 8, banked 0, frozen [12-28]; a second miss with 0 banked returns not_eligible and streak 0; demo cannot read the table, insert is denied, and state(other uid) is denied. Shots: /tmp/overnight/builder/shots/t31t_trends.png, t31h2_.png (toast, mocked apply=true because the harness pre-load consumes the real one), t31demo_.png (22 days · 2 freezes saved).
- 2026-12-29 02:00 verifier: DONE (2x). Reviewed the 4000 diff against 3000: the overview bodies change only in fz/cont/isl/runs (freeze bridging, len counts goal days only) plus the 2 new keys. _for stays service_role only. In a rolled-back test on live: RLS is on; qa-verifier-1 sees 0 rows of others; a direct insert gives permission denied; streak_freeze_state(sam) gives not allowed; overview_for(sam) gives permission denied. apply_streak_freeze() returns not_eligible (run < 3). With Dec 28 (60/100) frozen, current_streak goes from 0 to 2, best 2, goal_days still 2. sam and demo show 22/22/22 with banked 2. In the UI, with a real freeze row on qa-verifier-1 (now deleted): the Home streak tile reads '2 days · Saved by a freeze', the Trends Mon bar is the dashed ice-blue frozen outline over the 60 oz bar, and the streak card reads 2 days. Demo Trends shows '22 days · 2 freezes saved'. 0 errors.
