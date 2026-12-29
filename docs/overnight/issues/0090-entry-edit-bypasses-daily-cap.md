status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations (update_entry_amount, guard_water_entry_cap / water_entries_zz_cap trigger)

## Problem
The 400 oz per-day cap and the 60-per-hour log limit (guard_water_entry_cap) run only on BEFORE INSERT. update_entry_amount (SECURITY DEFINER, which authenticated users can call) checks only 0 < v <= 128 per entry and the 72 h window, never the day total. Logging many small entries and then editing each up to 128 oz goes past the cap without limit, and the 72 h window means the last 3 days can be inflated too. That inflates the friends leaderboard, crew, group week totals, challenges and streaks, which is exactly what the cap exists to stop (related: 0043, 0059).

## Repro
As qa-bug_hunter-1, in a rolled-back DO block with role authenticated:
1. Insert entries until today's total is 399 oz, then insert a 1 oz entry (id1). Total 400.
2. A further 1 oz insert is rejected: "That's more than a day's worth".
3. `select update_entry_amount(id1, 128)` succeeds.
4. Today's total is now 527 oz (`RESULT before=0 after=527.0`).

Repeated across 60 logs an hour, this reaches thousands of ounces a day. Direct REST UPDATE isn't possible (no UPDATE grant or policy), so the RPC is the only path.

## Proposed fix
In update_entry_amount, before the update:
```sql
perform pg_advisory_xact_lock(hashtext('water_cap:' || uid::text));
select coalesce(sum(amount_oz),0) into v_total from water_entries
 where user_id = uid and id <> e.id
   and created_at >= (tally_day_in(e.created_at, user_tz(uid))::timestamp at time zone user_tz(uid))
   and created_at <  ((tally_day_in(e.created_at, user_tz(uid)) + 1)::timestamp at time zone user_tz(uid));
if v_total + amt > 400 then raise exception 'That''s more than a day''s worth. Check the amount.'; end if;
```
Or move the day-total check into a BEFORE UPDATE OF amount_oz trigger shared with insert, which is the better choice so future RPCs can't miss it. Also consider firing group_goal_hit_post on an amount update that crosses the goal, since it's insert-only today, so an edit that hits the goal posts nothing.

## Acceptance criteria
- Repeating the repro raises the cap error at step 3, and the total stays at 400.
- Editing an entry down, or up while staying at or under 400, still works.

## Notes log
- 2026-12-29 bug_hunter: found while reading RPC bodies. Reproduced in a rolled-back transaction as qa1, so no data was left behind.
- 2026-12-29 patcher: migration 20270208003100_water_entries_cap_on_update.sql is live. New BEFORE UPDATE OF amount_oz/created_at/local_day trigger water_entries_zz_cap_update: day total excluding the row + new amount must be ≤ 400, with the same advisory lock and message. Both cap triggers are now gated on 'current_user authenticated/anon OR auth.uid() not null', so definer RPCs (update_entry_amount, coach_edit_log, tap logging) are covered too; cron and service paths without a JWT sub stay exempt. The insert cap now sums by local_day (0088). Verified as sam (rolled back) at 301 oz with a 1 oz entry: edit to 90 ok (390), edit to 128 P0001, inserting 100 P0001.
- 2026-12-29 01:04 compliance_lead: reviewed 9d5e7f2. This closes a 1.4.1 safety gap: edits can no longer push a day past 400 oz. The error copy is calm, with no exclamation points or medical claims. No compliance concerns.
- 2026-12-29 01:05 verifier: DONE (2x, rolled back, qa-verifier-1). Repro: 7x50 + 49 + 1 (id1) totals 400. A further 1 oz insert raises "That's more than a day's worth. Check the amount." As authenticated, update_entry_amount(id1,128) raises the same and the total stays 400. Editing a 50 down to 20 works, back up to 50 (400) works, and 51 (401) raises. Final total 400.
- 2026-12-29 bug_hunter: VERIFIED live as qa1 (rolled back). At 400 oz, editing 1 oz to 128 now raises "That's more than a day's worth", editing down to 0.5 works, and the total is 399.5.
