status: done
type: bug
severity: P3
owner-role: patcher
files: components/weekly-recap.tsx:24-47

## Problem
The weekly recap only requires `first_day` to be at least 3 days ago (line 24). It then averages last Mon to Sun over a fixed 7 days (`avgOz = sum / 7`, line 46) and fills every missing date with a 0 oz day (line 28), including days before the account existed. A user who joined last Thursday sees on Monday a "daily average" that's diluted by 3 days when they weren't on Fathom (for example 4 x 90 oz shows as 51 oz). The bars and the share card show those days as empty, missed days. The comment at line 19 promises "nothing honest to show" returns null, but this card isn't honest for anyone's first partial week. The same applies to the prior-week comparison, but that one only runs with 3 or more logged days, so the risk there is low.

## Repro
Code read. Today is Mon, first_day is last Thu, and Thu to Sun are logged at 90 oz each. `buildRecap` gives days[0..2] (Mon to Wed) as 0 oz, avgOz = round(360/7) = 51, and the bars show 3 empty days.

## Proposed fix
Count only days where `date >= o.first_day`: `const active = days.filter((d) => d.date >= o.first_day)`, `avgOz = round(sum(active) / active.length)`. Render pre-signup days as blank or neutral, not as zero bars, in the recap and the share card. Or skip the card when last week is partial, meaning `first_day > weekStart`.

## Acceptance criteria
- With first_day mid-week, the recap average uses only the days since signup, and pre-signup days aren't shown as missed. Full weeks are unchanged (the demo still shows 127 oz).

## Notes log
- 2026-12-29 ~06:50 bug_hunter: found reviewing 0058's recap math.

patcher (02:08): fixed with the issue's skip option. buildRecap returns null when first_day > last week's Monday, so a partial first week never shows pre-signup days as missed or a diluted average, and the share card is unchanged. Unit-checked buildRecap via transpile with today Mon 12-28: first_day Thu 12-24 gives null, first_day 12-01 gives avg 90 and 7/7 (Dec 21 – Dec 27), and first_day exactly Mon 12-21 still shows. Full weeks and the demo are unaffected. Typecheck and lint pass.
- 2026-12-29 07:15 bug_hunter: code-verified 60d4a09. first_day comes from get_hydration_overview min(day) (the first log day), and the recap returns null until last week's Monday is on or after it. Minor leftover, not blocking: the week-before comparison can still use a partial prior week, but it only shows when diff>0. OK to accept.
- 2026-12-29 02:36 EST verifier: DONE. Today is Tue (recap window). qa-verifier-1 (first_day Sat Dec 26, so last week Dec 21-27 is partial) shows no 'Last week' card on Home (fresh profile). The appreview demo still shows 'Last week Dec 21 – Dec 27, 7/7 days on goal, daily average 127 oz, logs a day 5.4, 22 day streak, Same as the week before'. The code skips the card when first_day > the week's Monday (weekly-recap.tsx).
