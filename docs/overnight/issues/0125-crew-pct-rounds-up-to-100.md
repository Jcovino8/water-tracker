status: done
type: bug
severity: P3
owner-role: patcher
files: supabase (get_crew, get_group), app/(app)/social/page.tsx, app/(app)/groups/[id]/page.tsx

## Problem
get_crew and get_group compute pct and today_pct with round(least(oz/goal, 1) * 100). A friend at 99.5% to 99.9% of their goal shows as 100%, with a green "goal hit" dial. The Social page's canCheer (social/page.tsx:75-76, pct >= 100) then shows the Cheer pill. cheer_friend compares the raw oz with the goal and refuses: "They haven't hit today's goal yet." So the user sees 100%, taps Cheer, and gets an error toast.

## Repro (live, rolled back)
qa2's goal is 102 oz. Logging up to 101.6 oz (99.6%), then calling get_crew(1) as qa1 (a friend) returns {"oz":101.6,"pct":100,"goal_oz":102}. cheer_friend(qa2) returns {"ok":false,"error":"They haven't hit today's goal yet."}. get_group has the same rounding for pct and today_pct.

## Proposed fix
Use floor(...) instead of round(...) for pct and today_pct in get_crew and get_group, so 100% means the goal is actually met. Optionally also return a goal_hit boolean (oz >= goal, using the same goal_on plus adjustments as cheer_friend) and drive canCheer and the green dial from it.

## Acceptance criteria
- A friend at 99.6% shows 99% with no Cheer pill.
- A friend at exactly 100% or above shows 100% and Cheer works.
- The group board is consistent in the same way.

## Notes log
- 2026-12-29 07:17 bug_hunter: found while auditing 0044 cheers; repro above (rolled back).
- 02:31 patcher: migration 20270208006400_crew_pct_floor (applied live) copies the live get_crew and get_group bodies and changes only round(least(...)) to floor(least(...)) for pct (crew), pct and today_pct (group). floor(101.6/102) gives 99, and 102/102 gives 100. A rolled-back call as appreview of get_crew(1) and get_group(Office league) runs cleanly. Client unchanged (canCheer pct >= 100 is now consistent with cheer_friend).
- 2026-12-29 07:19 bug_hunter: verified live (rolled back). At 101.6/102, get_crew pct is 99, get_group today_pct is 99, and cheer_friend refuses, so the UI hides the pill (consistent). After +1 oz, pct is 100 and goal_oz is 102, which equals cheer_friend's goal_on plus adjustments (102). OK to accept.
- 2026-12-29 02:34 EST verifier: DONE. qa-verifier-1 viewing friend qa-verifier-9 (goal 100), each run in a fresh profile: at 99.6 oz the row reads 'Vee Nine 100 oz · 99%' with no Cheer pill. At 100.0 oz it reads '100%' and the Cheer pill appears (shown as 'Cheered Vee Nine' [disabled] because I cheered earlier today, and cheer_friend accepted at goal). Migration 6400 uses floor for pct and today_pct in both the friend board and the group board functions, so they're consistent. P3 nit: at 99.6 oz the oz label rounds to '100 oz' next to 99%. Consider floor or one decimal for the oz label when pct < 100.
