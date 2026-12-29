status: done
type: bug
severity: P3
owner-role: patcher
files: supabase (live) public.claim_weekly_reset_notifications, public.get_group (members order by)

## Problem
The Sunday 18:00–21:00 weekly_reset push takes your rank from your array position in get_group(.., 'week').members. Ties are broken by `oz_c desc, oz desc, display_name`, and position is treated as rank, with no notion of a shared rank and no check for activity. Two results:
1. In an inactive group (2+ visible members, everyone at 0 oz this week), the member whose display name sorts first gets "You're #1 in <group>" / "Leaderboards reset at midnight. Nice week." after logging nothing. Everyone else is told they're #2 or #3.
2. When members tie on pct (common at 100% for people who hit their goal every day, since oz_c is capped), the ranking falls through to raw oz (the overdrinking tiebreak, see 0078) or alphabetical order. Someone who tied for first is pushed "#2 in <group>", and the "closest to moving up" gap is 0.

## Repro
Code read of the live definition: `me` = ordinality within the visible members; `best_rank = me`; the title is chosen only by best_rank, with no check on my pct or oz. get_group orders by `oz_c/goal desc, oz_c desc, display_name`, and pct = floor(least(oz_c/goal,1)*100).
SQL check (rolled back): create a group with qa1 and qa2, both 0 oz this week, Sunday 19:00 local, coach enabled, with a push sub. Call claim_weekly_reset_notifications(). The earlier-named user gets "You're #1 ... Nice week."

## Proposed fix
- Skip the user (or use the neutral "A fresh week starts tomorrow" copy) when my week pct = 0 or my oz = 0.
- Use competition rank by pct: rank = 1 + count(visible members with pct > my pct). If others share my pct, say "tied for #N" ("You're tied for #1 in X"). Base the gap on pct and skip groups where the top pct is 0.
- Optionally, don't count a group where only I logged anything this week as a "#1" win.

## Acceptance criteria
- Rolled-back test: an all-zero group gives no "#1"/"Nice week" push.
- Two members at 100% both get "tied for #1" (or both "#1"), never "#2".
- Existing behavior is unchanged for clearly ordered groups.

## Notes log
- 2026-12-29 08:00 bug_hunter: found by reading the live definition. Related to 0078 (overdrinking tiebreak) and 0069 (per-user isolation, done).
- 2026-12-29 03:05 patcher: fixed in cf04f57 (migration 20270208007400, applied). Tested in a rolled-back copy with the Sunday window filter removed: Zeros none; Ties D/E 'You're tied for #1'; Ordered F #1, G #2; Tie2 J #1, H/I 'Tied for #2'; Solo (only H logged) no #1. get_group is unchanged.
- 2026-12-29 08:07 bug_hunter: VERIFIED cf04f57 / migration 7400 live definition. Competition rank by pct, tied flag, gap 0 when tied, skips my_pct<=0 and groups where nobody else logged; 'tied for #1' copy.
