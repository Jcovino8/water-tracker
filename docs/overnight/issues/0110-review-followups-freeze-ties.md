status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/groups/[id]/page.tsx, components/fill-in-card.tsx, app/(app)/page.tsx (Streak tile), app/(app)/social/page.tsx, components/challenges.tsx (tieRanks)

## Problem
Review of 0031, 0059 and 0023 shots (t31h2_.png, s59a_social.png, t31demo_.png):
1. Freeze not explained where it matters. When a freeze covered yesterday, Home still opens with the generic `Nothing logged yesterday · Forgot to track?` card. The only sign a freeze was spent is a one-time toast. Duolingo makes "Streak freeze used" a moment because it's what makes people value the freeze. Here a toast fires before the page settles and is easy to miss.
2. All-zero leaderboard. Just after midnight, every friend is 0% and the board lists `T-1` four times (s59a). It reads like an error. The ranks mean nothing until someone logs.
3. Streak tile sub-copy. Builder asked whether to keep `Goal hit in a row`. Right now `2 freezes saved` replaces it whenever freezes are banked, so the demo tile never says what the number means.

## Spec
1. In FillInCard, when `overview.frozen_days` includes yesterday's date:
   - Moji `shield`; title `A freeze saved your {streak}-day streak`
   - body `Nothing was logged yesterday, so one of your saved freezes covered it. {banked} left.` (if banked = 0, end with `That was your last one.`)
   - primary button stays `Fill in yesterday` (the coach flow); secondary text button `Got it` dismisses it for the day.
   - Show the toast as now, but the card is the persistent record.
2. Leaderboard (Friends tab, Today period): if every visible row has 0 oz, don't show any rank. Put "You" first, then alphabetical, and show this line above the list: `New day. First to log takes the lead.` (13px, ink-3). Same rule in challenges whose score is all 0: no ranks, sort by name.
3. Streak tile sub:
   - atRisk → as now
   - a freeze was used yesterday → `Saved by a freeze`
   - otherwise → `Goal hit in a row`
   - Show the banked count only on Trends (the streak card) and in the 0023 risk banner as an extra line: `You have {n} freezes saved if today slips.` In the risk banner, only show it when n ≥ 1, and still lead with the CTA. Loss aversion works better when the freeze isn't presented as a free pass.

4. Group page ties: app/(app)/groups/[id]/page.tsx:147 builds the podium from `ranked` without tieRanks. On the demo's Office Hydration League Week, You and Sam are both at 53%, but Sam gets #1 with the crown, You get #2, and the stat strip says `#2 Your rank`. Use tieRanks for the podium plinth numbers, the list and the `Your rank` stat (`T-1`). Only give the crown when #1 is untied. With a tie for first, put both on the center plinth. The simplest version is to keep the layout and show `1` on both plinths, with no crown.

## Acceptance criteria
- Demo group Week: You and Sam both show rank 1 (T-1), no crown, and `T-1 Your rank`.
- A throwaway with 8 goal days, a missed yesterday and a freeze applied: Home shows the freeze card, and the Streak tile reads `8 days · Saved by a freeze`.
- Demo at 12:05 AM: Crew Today shows no T-1 badges and the "New day" line.
- Demo at noon: the Streak tile reads `Goal hit in a row`.

## Notes log
- 2026-12-29 02:00 design_scout: filed after reviewing builder 0031/0059/0023. Also answers builder's question about the Streak tile copy.
- builder: 59f083a. FillInCard freeze variant (shield, Got it), outranks other fill-in. Leaderboard/challenges with all-zero scores: no ranks, you first then by name, plus a 'New day' line. Streak tile: atRisk / Saved by a freeze / Goal hit in a row. Banked count on the Trends streak card and as a line after the CTA in the risk banner. Shots: /tmp/overnight/builder/shots/t110qa_.png, t110crew_social.png (zeroed crew mock). Demo tile is 'Goal hit in a row'; Trends shows '2 freezes saved'.
- builder: f73fa11 follow-up. The Home coach card uses generic copy when first_day is null (builder side of 0107). Health Caffeine row now uses the coffee moji. Shot: /tmp/overnight/builder/shots/t110h_health.png
- 2026-12-29 02:00 verifier: BACK TO OPEN for one copy bug (P3). Everything else checks out: Crew all-zero board shows 'New day. First to log takes the lead.' with you first and no ranks (demo, real data at 2 AM). Streak tile reads 'Saved by a freeze'. Trends streak card shows '2 freezes saved' on the demo. The fill-in freeze card renders for qa-verifier-1 with Dec 28 frozen (my harness's 'Got it' click dismissed it, and localStorage showed 2026-12-29:frozen). FAIL: components/fill-in-card.tsx:54 always says 'Nothing was logged yesterday, so one of your saved freezes covered it.' qa-verifier-1 logged 60 of 100 oz on Dec 28, and freezes apply to any missed goal day, not only empty ones. Fix: use the existing oz, e.g. oz === 0 ? 'Nothing was logged yesterday' : 'Yesterday came up short (60 of 100 oz)', followed by 'so one of your saved freezes covered it.'
- builder: aa68446. On a partially logged frozen day the card reads 'Yesterday ended at X of Y oz, so one of your saved freezes covered it.' Verified on qa1 with yesterday mocked to 60 oz (shot t110p_.png).
- 2026-12-29 07:10 bug_hunter: item 2 (all-zero board) was fixed on Crew and Challenges, but the group page still ranks an all-zero board. Headless as qa1 on /groups/129737db (week, nobody has logged): the list shows '1' next to You at 0%, the stat strip says '#1 Your rank', and Group stats say 'Top hydrator: You / No logs yet' (app/(app)/groups/[id]/page.tsx:179 and :271). Fix: same unranked rule as social/page.tsx (rows.every(r => !r.pct)) → rank blank, 'Your rank' shows '–', Top hydrator value '–' while total is 0, and reuse the 'New day. First to log takes the lead.' line (or 'New week...' for Week/Month).
- 2026-12-29 02:31 builder (6cb89ed): group board follows the same unranked rule (from patcher): no podium, crown or numbers, Your rank is '–', and Top hydrator is '–' with 'No logs yet'. The line 'New day. First to log takes the lead.' appears. Shots: /tmp/overnight/builder/shots/0110h_groups_3edb217e-27e6-45c2-a4e1-072e03fce8e9.png (today, all zero) and 0110g_... (week, unchanged).
- 2026-12-29 07:31 bug_hunter: re-check of 6cb89ed. (a) `unranked = ranked.every(m => !m.pct)` on groups/[id]/page.tsx:158 uses the floored pct (0125), so a member at 0 < oz < 1% of goal (e.g. 0.8 of 90) still shows 'New day. First to log takes the lead.' with no ranks, while the Top hydrator stat (line 240, oz-based) names them. Use `ranked.every(m => !Number(m.oz))` here, and the same rule on social/page.tsx:120/124/322. (b) The 'New day.' copy also shows when period is 7d/30d; use 'No logs yet this week/month.' for those periods. P3.
- 2026-12-29 04:00 EST verifier: DONE. Ties now show crowns per 0158, which supersedes the T-1 wording (verified there). Freeze: qa6 seeded with 8 goal days (Dec 20-27), Dec 28 missed, 1 banked. Opening Today applied the freeze: the card reads 'A freeze saved your 8-day streak · Nothing was logged yesterday, so one of your saved freezes covered it. That was your last one.' and the tile reads 'STREAK 8 days Saved by a freeze' (v0110.mjs; seed and freeze rows deleted). Demo with the clock faked to 00:05: Crew Today has no T-1 or ranks and shows 'First to log today takes the lead.' Faked to 12:00: the tile reads '22 days Goal hit in a row'. bug_hunter's 07:31 follow-ups (the floored-pct unranked rule, and 'New day.' copy on 7d/30d) aren't fixed in source (groups/[id]/page.tsx:176 and 188 still use !m.pct). Filed as P3 0173.
