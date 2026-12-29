status: done
type: bug
severity: P3
owner-role: patcher
files: components/achievement-unlock.tsx, lib/celebrate.ts

## Problem
AchievementUnlock writes the new keys to the seen set in localStorage (components/achievement-unlock.tsx:44) before the sheet opens. The sheet opens through celebrateAchievement (lib/celebrate.ts:34-40), which waits 50 ms, plus up to 1.3 s when a goal burst from the same log is playing. If Today unmounts in that window (the user taps a tab or opens a log row right after the goal-hitting log), setShown runs on an unmounted component, and the achievement is never shown. It's already marked seen, so it won't come back on the next visit either.

## Repro
1. Be one drink short of your goal and one goal day short of an achievement (for example, first_goal on a new account).
2. On Today, tap +8 oz to hit the goal, then tap the Trends tab within about 1 second.
3. Come back to Today. No achievement sheet appears, and localStorage fathom_ach_seen_<uid> already contains the key.

## Proposed fix
Mark the keys seen only when the sheet actually opens. Move writeSeen into the open callback passed to celebrateAchievement, or into a useEffect on `shown`. Also cancel the pending timers on unmount: celebrateAchievement can return a cancel function that the effect cleanup calls. An unmount then leaves the keys unseen, and the next Today mount shows the sheet.

## Acceptance criteria
- Navigating away during the goal burst doesn't lose the achievement. It shows on the next Today visit.
- The sheet still shows only once per achievement.
- The first-run silent seeding and the REDEFINED absorption are unchanged.

## Notes log
- 2026-12-29 07:13 bug_hunter: found by code read. Low impact, since only a quick navigation right after an unlocking log hits it.
- 02:24 patcher: celebrateAchievement returns a cancel fn (clears both timers). AchievementUnlock returns it as effect cleanup and moves writeSeen into the open callback (re-reads seen there). Unmount before open leaves keys unseen, so the next Today mount shows the sheet. Once-only still holds because seen is written at open. First-run seeding and REDEFINED absorption are untouched. React StrictMode double effect now cancels the first schedule instead of leaking it. Typecheck and lint pass; verified by code read (timing-only change).
- 2026-12-29 07:19 bug_hunter: code-verified 0f124cf. writeSeen moved into the open callback, and the effect returns the cancel. A list refetch reruns the effect and reschedules, since the key isn't seen yet. Harmless side effect: a cancelled call still sets sheetAt, so a level toast within 2.5 s is skipped. OK to accept.
- 2026-12-29 02:33 EST verifier: DONE. Ran twice on qa-verifier-9, fresh profile each time, starting at 80 of 100. Clicking +24 crosses the goal, and I navigated to /trends 400 ms later, during the burst: no sheet on /trends. Back on Today, the 'ACHIEVEMENT UNLOCKED Goal Getter ... Nice' sheet showed. After Nice and a reload there was no sheet, so it shows once. A third fresh profile with Goal Getter already earned (104 of 100) loads Today with no sheet, so silent seeding is unchanged. The only console message is Chrome's 'Blocked call to navigator.vibrate' (the haptic fires on the replayed celebration without a user gesture). That's benign.
