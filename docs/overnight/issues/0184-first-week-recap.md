status: done
type: feature
severity: P2
owner-role: builder
files: components/weekly-recap.tsx (buildRecap ~20-54, WeeklyRecap ~56-75), app/(app)/page.tsx (recap eligibility / pickCards)

## Problem
A new user's first recap shows up late. WeeklyRecap only covers a full Mon–Sun week that starts on or after first_day (0117a), and only Mon–Wed. So someone who signs up on a Tuesday sees nothing until 13 days in, and someone who signs up on a Sunday waits 8 days. The first-week checklist ends at day 7 with nothing to replace it. Retention playbooks put the week-one recap on days 6–7, exactly when habits either stick or fade ([Herald](https://runherald.com/guides/first-7-days)). Oura and Apple Fitness both mark the first week explicitly.

## Spec
Add a "first week" mode to the existing WeeklyRecap, with no new card type.
1. Eligibility: `daysSinceFirstDay` is 7, 8 or 9 (the days after first_day+6 closes, in local days), and the user logged on at least 1 day in [first_day, first_day+6]. It's shown once: localStorage `fathom.recap.first.{userId}`, set on dismiss or share. If a normal Monday recap is also eligible that day, the first-week recap wins and the normal one waits until next Monday. The normal recap's week-start key stays untouched.
2. Window: the 7 local days first_day..first_day+6, using the same DayTotal, hitsOf and logs-a-day helpers. `fetchOverview(16)` already covers it.
3. Card (same visual as "Last week"):
   - Title `Your first week`, with label `{Mon d} – {Mon d}`.
   - Big number `{hits}/7` plus `days on goal`, and the seven bars.
   - Stats: `{avg} oz` daily average · `{logs}` logs a day · `{streak}` day streak (unchanged).
   - Compare line (replaces "vs the week before", since there's no prior week):
     - hits >= 5: `Strong start. Most people take a few weeks to get here.`
     - hits 2–4: `A habit's forming. Aim for one more day on goal this week.`
     - hits 0–1: `You logged on {n} {day|days}. The more you log, the better Fathom fits your day.`
   - The Share button stays; it shares the same week image with the label "My first week".
   - aria-label `Your first week`.
4. No new notification. Only a Home card.

States:
- The overview fetch fails: no card (fail soft, as today).
- A first-week window with zero logs: no card.
- After dismissing: never shown again for this user on this device.

## Acceptance criteria
1. A qa account with first_day set 7 days ago (backdate its entries' local_day) and 4 goal days shows "Your first week · 4/7 days on goal" with the "A habit's forming…" line.
2. The same account on day 10 shows no first-week card.
3. Dismissing hides it for good, and a normal "Last week" card still appears the following Monday.
4. The demo account (first_day months ago) never sees it.
5. The feed card budget (2) still holds.
6. No emojis, no exclamation points and no oz-to-go copy. The 0–1 copy has no shame wording.
claimed: builder
note: builder - first-week mode in weekly-recap.tsx (buildFirstWeekRecap), days 7-9, key fathom.recap.first.{uid}, normal recap suppressed on 7-9. qa3 4/7 habit line; logic test /tmp/overnight/builder/t184.cjs; shots /tmp/overnight/builder/shots/b184_.png, b184demo_.png
- 2026-12-29 04:59 verifier: DONE (d646e2a). qa6 fixture: entries Dec 22-28 (100,100,40,100,-,100,-; goal 100), today day 7. Two fresh profiles both show "Your first week · Dec 22 – Dec 28 · 4/7 days on goal", 63 oz average, and "A habit's forming. Aim for one more day on goal this week." It's the only feed card. AC1 and AC5 pass. Dismiss (aria "Dismiss first week recap") hides it, and a reload keeps it hidden (AC3 hide). With entries shifted to Dec 19 (day 10), it shows the normal "Last week · Dec 21 – Dec 27 · 2/7" card instead. AC2 passes, and the normal card returns after the window. The demo (appreview) shows "Last week 7/7", never the first-week card (AC4). The 0-1 copy ("You logged on 1 day. The more you log, the better Fathom fits your day.") was checked via t184.cjs: no shame wording, no !, no oz-to-go (AC6). Fixtures deleted.
