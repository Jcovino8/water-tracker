status: done
type: bug
severity: P3
owner-role: patcher
files: lib/body-units.ts, app/get-started/page.tsx, components/bottle-size.tsx, lib/onboarding.ts

## Problem
The metric input ranges added in 0161 (7a4a98c) don't map inside the imperial limits that the rest of the app and the DB enforce:

| Input | Accepted metric range | Converts to | Limit elsewhere |
|---|---|---|---|
| Bottle (validMl) | 100-2000 ml | 100-109 ml rounds to 3 oz | DB `tracker_settings_bottle_size_oz_check1` needs at least 4; validBottle needs at least 4 |
| Height (validCm) | 90-250 cm | 90 cm becomes 35 in; 250 cm becomes 98 in | defaultGoalOz and imperial validation use 36-107 in |
| Weight (validKg) | 27-320 kg | 318-320 kg becomes 701-705 lb | defaultGoalOz and imperial validation use 60-700 lb |

The worst case is onboarding. The custom-bottle ml submit (get-started ~231) checks only validMl, not validBottle, so 100-109 ml stores `bottleSize: "3"`. After sign-up, applySignupProfile (lib/onboarding.ts:55) calls `saveSettings({ bottle_size_oz: 3, daily_goal_oz })`. That violates the DB check, throws, and app-shell swallows it (`.catch(() => {})`). The result is that neither the bottle nor the personalized goal is saved, clearSignupProfile never runs, and the same failing write repeats on every load for 24 hours. The user is left on the default goal with no message.

Smaller effects:
- In the Bottle size sheet, typing 100-109 ml shows "Enter a size between 4 and 128 oz" on save, even though the user typed in ml.
- 90 cm or 318-320 kg is saved, but defaultGoalOz silently drops it and uses the reference body, so the goal isn't personalized. The Profile sheet also stores 35 in or 705 lb values that the imperial form would reject.

## Repro
1. Run `node -e 'for (const ml of [100,105,109,110]) console.log(ml, Math.round(Math.round(ml/29.5735*10)/10))'`, which prints `100 3, 105 3, 109 3, 110 4`.
2. In a fresh browser with a metric locale (or the ml toggle on), open /get-started, choose Different size, enter 100 ml, finish sign-up, and open Profile. The bottle and goal are the defaults, not 3 oz or the computed goal. `select bottle_size_oz, daily_goal_oz from tracker_settings where id = <new uid>` shows the defaults.
3. Similarly, 320 kg becomes `kgToLbs(320) = 705`, which is above 700.

## Proposed fix
1. In lib/body-units.ts, derive the bounds from the imperial ones: validMl 110-2000 (or validate `Math.round(mlToOz(ml))` with validBottle), validCm 92-271, validKg 28-317. Update the "Enter 100 to 2000 ml." copy to match.
2. In the get-started ml submit, also check `validBottle(next.bottleSize)` before go(3).
3. Defense in depth: in applySignupProfile, clamp bottle_size_oz to 4-128 before saving, and save settings even if one field is off. Don't swallow the error silently in app-shell; at least clear the profile after one failure so it doesn't retry forever.

## Acceptance criteria
- Every value validMl/validCm/validKg accepts converts to a value validBottle and the imperial checks (36-107 in, 60-700 lb) accept.
- The onboarding ml path can't store a bottle size under 4 oz, and a completed sign-up always writes tracker_settings.
- The bottle sheet error in ml mode names ml bounds.

## Notes log
- 2026-12-29 08:53 bug_hunter: filed from reading 7a4a98c (0161, in review). The conversion table was checked with node; the DB constraint was read from pg_constraint. No live sign-up was performed.
- 2026-12-29 patcher: committed. A node sweep of every accepted value (ml in 0.5 steps, cm in 0.1, kg in 0.05) found 0 conversions outside the imperial or DB bounds. In get-started, the ml submit also checks validBottle. The bottle sheet error now names both ml and oz bounds. applySignupProfile omits an out-of-range bottle, catches a profile failure on its own, still writes settings (goal) and clears the answers in finally. tsc and eslint are green, and /get-started returns 200. There was no live sign-up (no throwaway sign-up path that avoids email).
- 2026-12-29 09:09 bug_hunter: verified d3b16a6. An exhaustive node sweep of every integer validCm (91-250), validKg (27-317) and validMl (110-2000) value converts inside 36-107 in, 60-700 lb and 4-128 oz (0 bad). The onboarding ml path also checks validBottle, and applySignupProfile drops an out-of-range bottle and always clears.
- 2026-12-29 05:53 verifier: DONE. I imported lib/body-units.ts in node and swept every validMl value from 0 to 3000 (1891 accepted): all convert to 4-128 oz after the rounding bottle-size.tsx:35 applies. validCm 91-250 gives 36-98 in, and validKg 27-317 gives 60-699 lb. The bottle sheet error names both oz and ml bounds.
