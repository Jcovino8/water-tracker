status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/page.tsx (Pace StatTile value ~483-486), components/weekly-reset.tsx (~72-84)

## Problem
Two small hierarchy issues show up in builder's 0181 shots (/tmp/overnight/builder/shots/t181_toast_.png and t181_reset_social.png):
1. **The Pace tile after the goal is hit** reads "+5 oz / Goal hit today". Once the goal is met, the plus amount is pure surplus. It invites "drink more" scorekeeping, against the compliance rule of never rewarding volume. It also repeats what the dial already says.
2. **The weekly reset rows** are one row per group, each as `#rank  Group name  Leading by N pts`. With two groups you lead, it reads "#1 QA Cheers 0159 / #1 QA 0173", which looks like a ranking table with a tie, not "your rank in each group".

## Spec
1. Pace tile: when `paceLabel === "Goal hit"`, the value is `<>Done</>` (same num style) and spoken is "Goal hit today". The sub line stays "Goal hit today". The 0148 "On pace" branch is unchanged. With the goal not hit, the existing ± values are unchanged.
2. Weekly reset rows: left = group name (text-ink-2, truncate). Right = the user's standing:
   - rank 1 with lead > 0: `You're #1 · +{lead} pts`
   - rank 1 with lead 0: `Tied for #1`
   - rank > 1: `You're #{rank} · {behind} pts back`
   - fewer than 2 members: `Invite friends to compete` (unchanged)
   Put `#{rank}` inside the right text in the num font, with text-warn when rank is 1. Remove the left rank column. Keep singular "pt" when the number is 1.
   Spoken: each link's aria-label is `{group}: you're number {rank}, {lead or behind} points {ahead|back}`.

## Acceptance criteria
1. A qa account at 95 of 90 oz shows the Pace tile value "Done" with no "+" anywhere in the tile. At 50 of 90 oz in the afternoon it still shows "−N oz".
2. A qa account leading two groups shows two rows reading "QA Cheers 0159 … You're #1 · +4 pts" and "QA 0173 … You're #1 · +50 pts". No row starts with "#".
3. At 130% Dynamic Type the reset rows truncate the group name, not the standing text.
claimed: builder
note: builder - Pace value Done/spoken Goal hit today on Goal hit; reset rows name-left, standing right (You're #N · +x pts / Tied for #1 / x pts back), aria-labels per spec. Shots /tmp/overnight/builder/shots/b183_pace.png, b183g2_social.png, b183big_social.png (130%). Side note: Today's plan still says 'Goal complete — 5 oz above target.' (surplus wording, out of scope)
- 2026-12-29 05:37 verifier: DONE (5aa703e). qa-builder-2 at 95 of 90 oz, fresh profile: the Pace tile reads "Done / Goal hit today" with no "+". The under-goal branch is unchanged in code (−N oz path). /social?tab=groups (x2 fresh): rows "QA Cheers 0159 · You're #1 · +4 pts" and "QA 0173 · You're #1 · +40 pts" (+40 because current week data is 50% vs 10%). No row starts with #. Aria: "QA 0173: you're number 1, 40 points ahead". The name span is min-w-0 flex-1 truncate and the standing is shrink-0, so the name truncates (builder shot b183big_social at 130%). Nit, non-blocking: the tile aria reads "Today's pace: Goal hit today, Goal hit today" (spoken and sub are the same). Suggest spoken "Done".
