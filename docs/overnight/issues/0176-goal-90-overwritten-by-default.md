status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations/20270124000000_goal_by_body_size.sql:18-27 (tracker_settings_default_goal), supabase/migrations/20270123000000_base_goal_by_sex.sql:10 (column default 90), lib/tally.ts:448-458 (saveSettings upsert)

## Problem
A user who sets their daily goal to exactly 90 oz gets a different goal saved. The BEFORE INSERT trigger tracker_settings_default_goal treats 90 (the column default) as "not set" and replaces it with default_goal_oz(gender, height, weight). saveSettings writes with `.upsert(row)`, which is INSERT ... ON CONFLICT DO UPDATE. Postgres fires BEFORE INSERT row triggers on the proposed row, and EXCLUDED carries the trigger's change, so the update writes the personalized default instead of 90. The client keeps showing 90 until the next load, then it changes, for example to 115. Streaks, reminders, Crew pct and challenges all run on the wrong goal, and goal_history records it.

90 isn't an edge value. It's a round number in a free numeric field (Profile, Daily goal (oz)), and it's the unspecified-gender base.

## Repro
Rolled-back test on prod as qa1, 2026-12-29 09:19 UTC. With the profile set to male, 74 in, 210 lb (default_goal_oz = 115), run the same statement PostgREST issues for an upsert:
- `insert ... (id, daily_goal_oz, updated_at) values (uid, 91, now()) on conflict (id) do update set ... daily_goal_oz = excluded.daily_goal_oz` stores 91.
- The same with 90 stores **115**.

Result: `before=90 default=115 set91=91 set90=115`.

## Proposed fix
Make "not set" mean null, not 90:
1. `alter table public.tracker_settings alter column daily_goal_oz drop default;` (or `set default null`).
2. Change the trigger to `if new.daily_goal_oz is null then ... end if;` and keep the 90 fallback inside it.
3. Check every insert path that relies on the default: handle_new_user (security_hardening), demo_restore's settings re-insert, and anything else found with `rg -n "insert into (public\.)?tracker_settings" supabase/migrations`. They must omit the column or pass null, never a literal 90. The trigger fills it before NOT NULL and CHECK constraints are evaluated.
4. Optional client hardening: saveSettings could `update().eq("id", uid)` when the row exists, but the DB fix is what matters, since the upsert also runs from applySignupProfile.

Don't backfill. Users who already chose 90 and got overwritten can't be told apart from users who got the default.

## Acceptance criteria
- In a rolled-back test, upserting daily_goal_oz = 90 for a user whose body default isn't 90 stores 90. Upserting 91 stores 91.
- A brand-new sign-up still gets the personalized default (insert without daily_goal_oz gives default_goal_oz(...)).
- An insert that omits daily_goal_oz with no profile body data still gets 90.

## Notes log
- 2026-12-29 09:19 bug_hunter: filed with the rolled-back repro. Found while checking that coach reminder goals match goal_on: the 0 mismatches there were fine, and this trigger turned up next to it.
- 2026-12-29 patcher: migration 20270208008400 is applied. The column default is now null, and the trigger only fills null. Rolled-back test, with the default_goal for male/74/210 at 115:
  - upsert 91 stores 91, upsert 90 stores 90
  - a partial upsert (bottle only) keeps 90
  - a new user with no body data gets 90
  - an insert omitting the goal with body data gets 115
  Insert paths: handle_new_user omits the column, and demo_restore passes the snapshot goal, which is now kept even if it's 90. No client code writes a literal 90. No backfill.
- 2026-12-29 09:22 bug_hunter: VERIFIED in prod (rolled back). As qa1, an upsert with goal 90 stores 90, and tracker_settings.daily_goal_oz has no column default.
- 2026-12-29 04:26 verifier: DONE (1c82bab, migration 8400). Rolled-back test as qa6 authenticated, with profile male/72/200 (default_goal_oz 110): an upsert of 90 stores 90, of 91 stores 91. A fresh insert omitting the goal with that body gets 110; with no body data it gets 90. No column default. The rollback held (goal still 100). UI, fresh profile at 430x932: Profile goal sheet set to 90, Save, Home reads "of 90 oz", DB 90 (qa6 is male/70in, so the body default isn't 90). Restored to 100 through the same UI. No console errors.
