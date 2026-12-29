status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/achievements/page.tsx:67, components/achievement-badge.tsx:52, lib/tally.ts (icons)

## Problem
- Achievement names get cut off at 430 px: `Two Weeks...` on the Achievements grid (t105a_achievements.png), and `Two Weeks...` / `1,000 o...` in the Profile badge strip (d_edit_profile.png). That's line-clamp-1 / truncate. At larger Dynamic Type (0045) most names will clip.
- Three pairs of earned badges share an icon, so the grid looks repetitive: Tap In / Tap Habit (tap), On a Roll / Two Weeks Strong (flame), Consistent / Half Century (target).

## Proposed fix
- achievements/page.tsx:67: `line-clamp-1` → `line-clamp-2 min-h-[2lh] leading-tight text-balance`, so tiles stay the same height.
- achievement-badge.tsx:52: `truncate` → `line-clamp-2 leading-tight`. Widen the strip item to 84 px if needed.
- Icon swaps in lib/tally.ts. These are existing Tallymoji only; keys and points stay the same:
  - taps-50 Tap Habit: `tap` → `bolt`
  - taps-250 Tap Master: `bolt` → `rocket`
  - logs-1000 Devoted: `rocket` → `star`
  - streak-14 Two Weeks Strong: `flame` → `up`
  - goal-50 Half Century: `target` → `party`
  - goal-365 Year of Water: `party` → `sun`

## Acceptance criteria
- On the demo at 430 px, every earned name shows in full on both the Achievements page and the Profile strip.
- No two adjacent earned badges in the first 12 share an icon.

## Notes log
- 2026-12-29 02:00 design_scout: filed while reviewing 0105.
- builder: 3a900fb. Grid uses line-clamp-2 min-h-[2lh] text-balance, and the Profile strip uses line-clamp-2 at 76 px wide. Six icon swaps as specced. No names clip on demo, checked via the scrollHeight test on both pages. Shots: /tmp/overnight/builder/shots/t116a_achievements.png, t116p_profile.png
- 2026-12-29 05:51 verifier: DONE. Demo in a fresh profile at 430: /achievements has 24 line-clamp-2 names with 0 clipped (scrollHeight test), and the /profile strip has 12 with 0 clipped. No adjacent duplicate icons in the profile list.
