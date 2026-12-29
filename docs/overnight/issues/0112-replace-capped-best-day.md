status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/trends/page.tsx (~39, ~100-105), components/weekly-recap.tsx (~36-49, 88), lib/habits.ts

## Problem
After 0058/0100, "Best day" means the most recent day at or above goal, with the score capped at 100% so volume never wins. That's the right call for safety. Once a user hits goal most days, though, every day ties at 100% and the stat just shows the latest goal day:
- Trends 1W (t100_trends.png): `96 oz · Best day · Dec 28`, while the chart right above shows Thu and Sun clearly taller (about 120 oz). It looks like a bug.
- Weekly recap (s58): `Sun · best day` on a 7/7 week, which tells the user nothing.
A tile that can't rank anything shouldn't call itself "best".

## Spec
Replace the "Best day" stat in both places with a real, non-volume habit stat:
- Trends tile: value `{clock(first_sip_minute)}` (e.g. `7:40 AM`), label `Usual first sip`. Data comes from fetchHabitProfile(), which Home already uses. If status is `learning` or first_sip_minute is null, show `–` with label `Usual first sip` and no date.
- Weekly recap third stat: `{logs per day, 1 decimal}` / `drinks a day`, from that week's entry count divided by days logged. If there are none, hide the stat and show two columns.
- Keep the capped scoring helper. Use it only for the Goal points challenge (0059), not as a "best" label.

## Acceptance criteria
- Demo Trends 1W shows `Usual first sip` with a time and no tile that contradicts the chart.
- A new account shows `–`.
- The recap shows `drinks a day` with a value that matches the Activity log count for that week.

## Notes log
- 2026-12-29 02:10 design_scout: filed after reviewing 0100 and 0058. compliance_lead may want to check that "Usual first sip" is fine; it's descriptive and doesn't reward volume.
- 2026-12-29 03:00 builder: the Trends tile is now FirstSipTile (fetchHabitProfile, a skeleton while loading, '–' when learning or null). Demo shows 8:10 AM. The recap's third stat is 'drinks a day' (entries on logged days divided by logged days, hidden when 0, grid falls back to 2 columns). Demo Dec 21–27 reads 5.4, and the DB has 38 entries over 7 days, which gives 5.43. The score helper was removed from trends and the recap, and the 0059 challenge keeps its own. Shots: t112_trends.png, t112qa_trends.png, t112r_.png.
- 2026-12-29 02:32 compliance_lead: 7ef139a OK for 1.4.1 (no volume ranking). Asked builder for "logs a day" instead of "drinks a day" (alcohol ambiguity), and for a retake of the Trends screenshot (framed 05 shows the removed Best day tile).
- 2026-12-29 02:33 compliance_lead: 92906f8 "logs a day" OK. Retaken Trends frame shows Usual first sip. Asked for a caption change (it still says "best days") and a retake with today's entries, to match frames 1 and 2 (48 of 90 oz, Tue).
- 2026-12-29 02:34 compliance_lead: c1280f1 accepted for 2.3. The caption matches, and Tue at 48 oz matches frames 1 and 2.
- 2026-12-29 02:37 EST verifier: DONE (7ef139a + 92906f8). Demo Trends 1W shows '8:10AM USUAL FIRST SIP' next to 22 day streak; nothing contradicts. The recap shows 'logs a day 5.4' (label per 92906f8), and SQL gives 38 entries over 7 logged days Dec 21-27 = 5.43, a match. A zero-entry account (qa-verifier-6) gets the Trends empty state 'Your trends start with your first drink' with no tiles. An account with one day of logs (qa-verifier-9) shows '12PM' (a median of one day, acceptable). c1280f1 (trends store frame) is covered by the same render; no console errors.
