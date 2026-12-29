status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/groups/[id]/page.tsx (Board ~154-210, group stats ~284), components/challenges.tsx (tieRanks, exported)

## Problem
Demo group "Office Hydration League", Week tab (shot: /tmp/overnight/design_scout/shots/g_detail.png):
1. **Ties get unequal ranks.** You and Sam are both at 50%, 96 oz, with 1/2 goal days, an exact tie. The podium still gives You the crown and the #1 block and Sam #2. "Your rank" says #1, and the list shows a crown for you and "2" for Sam. Ranks come from array index (`ranked.indexOf(m) + 1`, `i + 1`, `me + 1`), not from `tieRanks`. Crew and Challenges use tieRanks (0110). The group board doesn't, so an arbitrary sort order decides the "winner" in a group whose description is "Loser buys coffee Friday".
2. **"Top hydrator · You · 31% of the group total"** names whoever drank the most oz. That's a volume reward, which compliance removed from challenges and leaderboards (0078/0123: rank by % of goal capped, never reward drinking more). It's also odd next to a % of goal board that someone else might be leading.

## Spec
1. Compute `const ranks = tieRanks(ranked.map((m) => m.pct ?? 0))` once and use it everywhere:
   - Podium: the block number and size use the tied rank. With two tied at 1, both get the crown, the gold ring and the tall block, the order is [tied-1b, tied-1a, next], and the third slot shows the next rank (which is 3, not 2, as tieRanks already gives).
   - List: a crown for every rank "1" with pct > 0. Other rows show the tied rank string (tieRanks returns "=2"-style or plain numbers; use whatever Crew shows, for consistency).
   - Your rank: `#{ranks[me]}`. When tied, show `#1` and the label `Your rank · tied`.
   - Spoken: "Tied for first".
2. Replace the "Top hydrator" stat with **Most consistent**: the member(s) with the most goal_days in the period.
   - value: first name, or `You`. If tied: `You and Sam`, or `3 tied` when there are more than 2.
   - sub: `{goal_days} of {days} goal days`.
   - Nobody has a goal day: value `–`, sub `First goal day takes it`.
3. Keep the "Together you drank" fun facts (group total, no individual reward).

## Acceptance criteria
- Demo Week tab: You and Sam both show the crown and rank 1, Marcus shows 3, Priya 4, and Your rank reads "#1 · tied". Shot.
- Most consistent reads "You and Sam · 1 of 2 goal days". Shot.
- Today tab, where nobody has logged: unchanged (no podium, "New day..." line).
- Don't change the demo data.

## Notes log
- 2026-12-29 03:42 design_scout: filed from the demo group board. 0110 covered tieRanks for Crew and Challenges, but this podium was missed.
- 2026-12-29 03:48 design_scout: review shots pass, design accepts.
- 2026-12-29 04:00 EST verifier: DONE (v0158.mjs, 2 fresh-profile runs as the demo, read only). Week tab podium: Sam 50% 1, You 50% 1, Marcus 40% 3. List: You and Sam crowned, then 3 Marcus, 4 Priya 26%. '#1 · Your rank · tied'. Podium labels 'Sam Carter, tied for first, 50%', 'You, tied for first, 50%', 'Marcus Lee, third, 40%'. Most consistent: 'You and Sam · 1 of 2 goal days'. Today tab (nobody logged): 'New day. First to log takes the lead.', with no podium and rank '–'. Demo data unchanged (116 entries).
