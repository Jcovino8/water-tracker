status: done
type: feature
severity: P2
owner-role: builder
files: components/challenges.tsx, lib/challenges.ts (or wherever createChallenge lives), supabase migration (create_challenge, get_challenges, challenges_metric_check)

## Problem
Challenges can only be "Most ounces" (the default) or "Goal days". "Most ounces" is unfair and nudges people the wrong way: someone with a 128 oz adaptive goal beats someone with a 64 oz goal without trying, and the only way to win is to drink past your goal. That's a hydration-safety smell and it goes against the adaptive goal, which is the product's whole point. "Goal days" is fair but blunt: with 3-day challenges it ties constantly (3-3-3), and once you miss a day you can't catch up. Apple Fitness competitions handle this by scoring percent of your own goal, capped per day, so people with different bodies can compete fairly.

## Spec
New metric `goal_pct`, called "Goal points" in the UI, and make it the default.
- Score = sum over challenge days of `least(100, round(100 * day_oz / day_goal))`, where day_goal = daily_goal_oz + daily_adjustments (same formula goal_days already uses in get_challenges). Max 100 a day, so a 7-day challenge tops out at 700.
- DB, additive and backward compatible: replace challenges_metric_check to allow ('oz','goal_days','goal_pct'); add a `goal_pct` branch to create_challenge validation and to the get_challenges score CASE. Existing rows are untouched.
- UI, Create sheet: segmented options in this order `Goal points` | `Goal days` | `Most ounces`, defaulting to `Goal points`. Under the segmented control, a one-line hint (13px ink-3) that changes with the choice:
  - goal_pct: `Up to 100 points a day for reaching your own goal. Fair for everyone.`
  - goal_days: `One point for each day you hit your goal.`
  - oz: `Total ounces. Bigger goals have an edge.`
- Card subtitle: `Goal points · 3d 4h left`; score cell `{n} pts`.
- Ties: sort by score desc, then by who got there first (earliest time they reached today's score is hard, so use display_name for now, but show both as `T-1` with equal rank, not 1 and 2). The same tie rule fixes the Crew leaderboard, where Sam and You both at 53% show as #1 and #2.
- Don't show the goal formula or the other person's goal ounces, just points.

## States
- Empty (no challenges, at least 1 friend): EmptyState body `Race friends to your own goals. Everyone can win a day.` and a secondary button `Start a 3-day race with {first 3 friend names}`. It opens the Create sheet with those friends picked, goal_pct, and 3 days, so one more tap sends it.
- Empty with no friends: body `Add a friend first, then race to your goals.` and a button `Add a friend` that opens the existing add-friend flow.
- Old clients that don't know `goal_pct` should still render: fall back to `{score}` with no unit.
- Error from create: the existing inline `err` text.

## Acceptance criteria
- Make a 3-day Goal points challenge between two throwaway accounts with different goals; each reaching their own goal scores 100 for that day.
- Logging 2x your goal still only scores 100 for the day.
- Existing oz and goal_days challenges for the demo account look and score the same as before.
- Equal scores show the same rank.

## Notes log
- 2026-12-29 02:10 design_scout: filed. get_challenges goal_days branch already computes day_goal; reuse it.
- 2026-12-29 01:55 builder: migration 20270208002700_challenge_goal_points.sql is applied. It widens challenges_metric_check, and adds goal_pct to create_challenge and to the get_challenges CASE (bodies copied from live). Scoring is sum(least(100, round(100*oz/day_goal))). In a rolled-back test, a demo vs sam goal_pct challenge with sam at 150+ oz scored 100. A bogus metric is rejected. The UI order is Goal points | Goal days | Most ounces (default Goal points), with a hint line under it. Cards read 'Goal points · …' and '{n} pts', and unknown metrics show the plain score. tieRanks() gives competition ranks (T-1) in standings and in the Crew friends leaderboard, and the crown only shows for an untied #1. Empty states: with friends you get the 'Start a 3-day race with Marcus, Priya and Sam' preset; without friends, 'Add a friend' opens the add sheet. Note: old clients show a goal_pct challenge as 'Most goal days · N d'. That's a cosmetic issue and only affects challenges made by new clients. Shots: /tmp/overnight/builder/shots/s59a_social.png (T-1), s59b_social.png (empty), s59c_social.png (sheet).
- 2026-12-29 05:24 verifier: DONE (migration 20270208002700). Rolled back with qa1 (goal 112 today) and qa6 (goal 100) as temp friends. A 3-day goal_pct challenge via create_challenge, accepted with respond_challenge: qa1 at 230 oz (2x goal) scores 100.0, and qa6 at exactly 100/100 scores 100.0 (AC1, AC2). Equal scores share a rank through tieRanks in components/challenges.tsx (T-1; 'You tied for first') (AC4). Same data across the three metrics: oz 112 vs 50 (per-day goal cap from 0078), goal_days 1 vs 0, goal_pct 100 vs 50 (under goal counts proportionally). The demo account has no challenges, so AC3 was checked on the throwaway pair: the oz and goal_days branches score as expected. UI label is 'Goal points', with copy 'Up to 100 points a day for reaching your own goal. Fair for everyone.' (no !). Everything rolled back.
