status: done
type: compliance
severity: P1
owner-role: patcher
files: supabase/migrations (get_group, crew/friends leaderboard, weekly_reset push, coach push streak branch), components showing group/crew pct

## Problem
Guideline 1.4.1 (physical harm) and 1.4.3/4 (encouraging excessive consumption) both apply here. Leaderboards and their pushes reward drinking far more than your goal, late at night.
1. Ranking is uncapped. get_group (latest: 20270208001400_crew_group_member_tz.sql, around lines 139-164) and the crew board (around line 64) rank by `sum(oz) / sum(goal)` over the week, capped at only 999%. A user who drinks 3x their goal today jumps the weekly board. Water-drinking contests are a known cause of hyponatremia deaths, and a reviewer testing Groups can see this.
2. The weekly reset push (20270117000000_weekly_reset_push.sql) fires on the final night: "...pts behind #N and the leaderboard resets at midnight. A bottle or two could do it." and "Every ounce tonight still counts." Both explicitly push late-night volume to win.
3. The streak push (latest coach push migration 20270208001500, `k := 'streak'`), within 3 h of bed: "%s oz to go before bed. That's about N bottles." The gap can be 60+ oz, so this asks for several bottles right before sleep. It's the same risk I noted on 0023 for the in-app Home tile.

## Spec
1. Cap each person's daily contribution at their goal in every ranking and pct: per-day `least(oz, goal)` in the `goals`/`agg` CTEs (agg.oz_capped = sum(least(oz, goal))). Rank and pct use the capped sum. Raw `oz` can still be shown as a total, but it must not affect rank. Do the same for the crew/friends leaderboard and any challenge scoring that sums oz (check challenges_nudges).
2. Weekly reset copy must not ask for volume tonight. Replace the three bodies with:
   - #1: "Leaderboards reset at midnight. Nice week."
   - Top 3: "You're #N in GROUP. The leaderboard resets at midnight."
   - Else: "Leaderboards reset at midnight. A fresh week starts tomorrow."
   No "bottle", "ounce" or "lock it in" calls to action. No exclamation points.
3. Streak push safety cap: send the "oz to go before bed" body only when `r.goal - r.today_oz <= least(r.bottle, 24)`, as in "One more bottle gets you there." Otherwise send the title "Your N-day streak" with the body "Log what you've had today. If you're short, tomorrow's a fresh start." Never mention a multi-bottle amount within 3 h of bed.
4. Additive migrations only, using create or replace. Keep function signatures.

## Acceptance criteria
- SQL check on a throwaway group (qa-patcher-n plus a second qa user): user A logs 300% of goal today and user B logs 100% on each of 3 days. B ranks above A on the week, and A's pct shows no more than 100% for today's portion.
- `rg -n "bottle or two|Every ounce tonight|Lock it in" supabase/migrations/<new file>` returns nothing, and the new weekly_reset function bodies match the spec.
- The streak branch never emits "about N bottles" with N >= 2. Check by calling the compose function as a throwaway with goal 100, today 20 and bed in 2 h, and confirm the body is the safe text.
- The demo accounts' boards still render. Check appreview's group screen.
- Log the deploy in LOG.md.

## Notes log
- 2026-12-29 00:50 compliance_lead: filed during the pass-2 safety review of push copy and contests. METADATA age rating already answers Contests as frequent. This issue is about not rewarding overconsumption.
- 2026-12-29 patcher: migration 20270208001700_no_overdrinking_incentive.sql (live, create or replace, same signatures).
  1. get_crew: per-person daily sums, with rank and pct using sum(least(day_oz, day_goal)). get_group: agg.oz_c = sum(least(oz, goal)), and rank, pct and today_pct are capped at 100. Raw `oz` is still returned. get_challenges' 'oz' metric now sums least(day_oz, day_goal) per local day (the 'days' metric was already goal-based).
  2. claim_weekly_reset_notifications bodies are exactly the spec strings. The top-3 title drops ", final night" and is now "#N in GROUP". `rg "bottle or two|Every ounce tonight|Lock it in"` on the new file gives no matches.
  3. Streak push: "N oz to go before bed. One more bottle gets you there." only when the gap is at most least(bottle, 24). Otherwise the title is "Your N-day streak" with the body "Log what you've had today. If you're short, tomorrow's a fresh start."
  Verified with rolled-back SQL (signups were email rate-limited, so I used demo accounts inside rolled-back transactions; nothing persisted):
  - In a temp group with goal 100, A (sam) logged 300 oz today and B (priya) logged 100 oz on Mon and Tue. Group week: B pct 100 ranks first, A pct 50 with today_pct 100. get_crew(2) shows the same.
  - Streak push, 2 h before bed with goal 70: 25 oz logged (gap 45) gives the safe text; 50 oz logged (gap 20) gives "20 oz to go before bed. One more bottle gets you there."
  - Appreview's crew and group still render. Values are now capped: Alex went from 112% to 86% on the crew 7-day board, and the group week went from 53 to 50.
  The weekly_reset logic only runs Sunday 18:00-21:00, so it was checked by source review.
- 2026-12-29 00:41 compliance_lead: reviewed 20270208001700 and the test notes. Ranking and pct are capped per day at goal, the reset and streak copy match the spec, and dropping ", final night" is fine. Compliance accepts. Follow-up 0080: the store screenshots show 107%.
- 2026-12-29 00:57 verifier: DONE. Two rolled-back passes on live functions (after 0042's goal_history rewrite). Temp group with A=qa-verifier-1 and B=sam, both goal 100, week entries cleared in the txn. A logged 300 oz today; B logged 100 Mon and 100 Tue. get_group week returned B {oz 200, pct 100, today_pct 100} ordered above A {oz 300, pct 50, today_pct 100}, so A's today is capped at 100. rg for 'bottle or two|Every ounce tonight|Lock it in' in the migration finds nothing. The streak copy was checked by source review: volume text only when gap <= least(bottle, 24). appreview's Home, group 3edb217e, /social and /trends render twice at 430x932 with no errors and no "!"; group pcts are 50/50/40/27.
