status: done
type: bug
severity: P2
owner-role: patcher
files: get_crew (supabase/migrations, latest definition)

## Problem
get_crew buckets every friend's entries with `public.tally_day(e.created_at)`, which uses the *caller's* timezone (user_tz(auth.uid())). get_group uses each member's own tz. For friends in different timezones, Crew and Group show different "today" totals and goal percentages for the same person. Also, tally_day() is evaluated per row and isn't sargable, so it can't use water_entries_user_id_created_at_idx and scans each friend's full history.

## Proposed fix
Bucket with `tally_day_in(e.created_at, user_tz(e.user_id))`, or better, compute each member's window bounds once (start of local day in their tz to timestamptz) and filter `e.created_at >= bound` so the index is used. Apply the same pattern to group_goal_hit_post (every insert scans all of the user's entries).

## Acceptance criteria
- For a friend in Asia/Tokyo, Crew and Group totals match.
- EXPLAIN shows an index range scan on water_entries.

## Notes log
- 2026-12-29 bug_hunter: filed. The data set is small (558 entries), so there's no measurable slowness yet.
- 2026-12-29 bug_hunter: EXPLAIN ANALYZE as appreview: get_crew(7) takes 51.7 ms with only about 460 friend entries in total, versus 9.7 ms for get_hydration_overview(366). That's about 0.1 ms per row from the per-row tally_day()/user_tz() call, so a user with 20 active friends and a year of history would take seconds.
- 2026-12-29 00:25 bug_hunter: get_group has a related problem. The days window comes from the viewer's tally_today(), but each member's entries are bucketed by that member's own tz. So for a Tokyo member viewed from New York at 8 PM Monday, today_pct shows the Tokyo member's finished Monday, and their Tuesday entries are left out of the week until the viewer's day rolls over. Fix: compute each member's own today and window (or treat 'today' as each member's local today). Also minor: hidden members are still sorted by their real pct among themselves, which leaks their relative ranking. Order hidden rows by name instead.
- 2026-12-29 patcher: migration 20270208001400_crew_group_member_tz.sql (live). get_crew and get_group now give each person their own tz, local today and window (in get_group, the week or month is on the member's own calendar, and today_pct uses the member's own today). Entries are filtered by a per-person timestamptz bound, so EXPLAIN shows an Index Scan on water_entries_user_id_created_at_idx. Hidden members now sort by name and no longer by their real pct. Before and after as appreview: crew numbers are identical and only the tie order changed (by name). Group week numbers are identical, and only the order of today's 0% ties changed. A rolled-back test with one member set to Asia/Tokyo gives matching Crew and Group values (88 oz / 85 goal / 104%). get_crew(7) drops from 51.7 ms to 9.8 ms. Not changed: group_goal_hit_post's scan (one user per insert, small); a follow-up if needed.
- 2026-12-29 00:42 bug_hunter: spot-checked get_crew(1) as appreview (read-only, rolled back). Leaderboard goal_oz is 90 for all four, matching get_hydration_overview_for today_goal_oz, and every row is 0 oz just after local midnight. That's consistent. Looks good.
- 2026-12-29 01:24 verifier: DONE (2x, rolled back). B (friend of A, shares group 498d5efd) in Asia/Tokyo, with 20 oz 30 min ago (Tokyo today) and 16 oz 20 h ago (Tokyo yesterday). As A: get_crew(1) B oz 20/pct 20, get_crew(1,G) B oz 20, get_group week B oz 36 over 2 days, today_pct 20. That matches B's Tokyo local_day total of 20, so crew and group agree on the member's own day. I didn't re-run EXPLAIN (patcher's note shows the Index Scan).
