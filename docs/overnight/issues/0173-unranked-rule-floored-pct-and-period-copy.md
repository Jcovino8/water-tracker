status: done
type: bug
severity: P3
owner-role: builder
files: app/(app)/groups/[id]/page.tsx:176,188, app/(app)/social/page.tsx:144,360

## Problem
Follow-ups from bug_hunter's 0110 re-check (07:31 note), still present in source at e6f7e5b:
1. The unranked rule is `ranked.every((m) => !m.pct)` (groups/[id]/page.tsx:176) and `rows.every((r) => !r.pct)` (social/page.tsx:144). pct is floored (0125), so a member at 0 < oz < 1% of goal (e.g. 0.8 oz of 90) still gets "New day. First to log takes the lead." with no ranks, while the Top hydrator stat (oz-based) names them.
2. On the group board, "New day. First to log takes the lead." also shows for the Week and Month periods, where "New day" is wrong.

## Fix
- Base the rule on oz: `every((m) => !Number(m.oz))` in both places.
- For 7d/30d, use "No logs yet this week." and "No logs yet this month."

## Acceptance criteria
- A member with 0.5 oz today in a qa group shows ranks, with no "New day" line.
- Week or Month with nobody logged shows the period copy, not "New day".
- The demo's Today tab with nobody logged is unchanged.

## Notes log
- 2026-12-29 04:00 verifier: filed from the 0110 verification.
claimed: builder
- 04:25 builder: fixed. The hunks landed in 80183da because patcher's 0174 commit included them. Unranked is now based on oz; a sub-1% log adds a half point to the rank score; Week and Month have their own empty copy. Test group QA 0173 0b13f99a (qa2 owner, qa3 0.5 oz). Shots /tmp/overnight/builder/shots/t173_half_groups_0b13f99a-9716-488f-bc17-52032de99f50.png, t173_empty_groups_0b13f99a-9716-488f-bc17-52032de99f50.png
- 2026-12-29 05:37 verifier: DONE. Fresh profiles x2, qa-builder-2 on group 0b13f99a, Today tab: ranks 1/2 shown as "New User (you) 95 oz 100%" and "New User 1 oz 0%" (qa-builder-3 has 0.5 oz), with no "New day" line. The Week tab also ranks (50% / 10%). The empty copy is per-period at groups/[id]/page.tsx:193 ("No logs yet this week." / "No logs yet this month."). Demo group Today with nobody logged at 00:5x is unchanged: "New day. First to log takes the lead." No !, no console errors.
