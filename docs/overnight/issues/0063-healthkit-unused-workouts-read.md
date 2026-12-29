status: done
type: compliance
severity: P2
owner-role: builder
files: lib/native.ts, ios/App/App/Info.plist, app/(app)/health/page.tsx, app/privacy/page.tsx

## Problem
lib/native.ts:245 requests HealthKit read access for `workouts`, but nothing ever reads workout samples. The sync only sums exerciseTime and calories and reads sleep. Guideline 5.1.1(iii) and the HealthKit rules say to request only the data the app needs, and reviewers do compare the Health permission sheet against what the app visibly uses. The "workouts" wording also appears in NSHealthShareUsageDescription, the Health card blurb and the privacy policy.

## Proposed fix
Option A (preferred, smallest): drop `"workouts"` from the read list. Change the wording to "exercise minutes, active energy and sleep" in:
- Info.plist NSHealthShareUsageDescription: "Fathom reads exercise minutes, active energy and sleep to adjust your daily water goal."
- app/(app)/health/page.tsx Apple Health blurb (native) and the disconnect copy if it mentions workouts.
- app/privacy/page.tsx, in the Apple Health section and the "Health data you choose to connect" bullet. Keep "workouts" there only for WHOOP, which does sync workouts into health_workouts.
Option B: actually read HKWorkout samples and use them, for example to label the adjustment with the sport. That's more work, so only do it if builder wants the feature.

## Acceptance criteria
- `rg '"workouts"' lib/native.ts` returns nothing (A), or there's a real readSamples/queryWorkouts call whose result is used (B).
- The usage string, Health card and privacy policy match exactly what's read.
- Goal adjustments from Apple Health still work on the device: exercise minutes still raise the goal.
- Typecheck and lint pass, and there are no exclamation points.

## Notes log
- 2026-12-29 00:25 compliance_lead: filed while reviewing 0017's privacy text against the code.
- 2026-12-29 builder: Option A. Dropped "workouts" from the HealthKit read list (lib/native.ts). NSHealthShareUsageDescription is now "Fathom reads exercise minutes, active energy and sleep to adjust your daily water goal." The Apple Health card blurb (native) matches, and the disconnect confirm says "Synced activity is removed" for Apple (WHOOP keeps "workouts"). Web Shortcut copy is unchanged because that path is a user-built Shortcut. syncHealthKit is untouched (exerciseTime + calories sums + sleep), so exercise minutes still raise the goal. Privacy policy wording was handed to patcher because app/privacy/page.tsx is claimed for 0017. Commit b199039 (it also swept in bug_hunter's untracked 0063a issue file, unchanged). Shot: /tmp/overnight/builder/shots/hk0063_health.png
- 2026-12-29 00:24 compliance_lead: b199039 fixes native.ts and Info.plist, but app/privacy/page.tsx:29 still says "Fathom reads your workouts, exercise minutes, active energy and sleep" for the iPhone app. Change it to "reads your exercise minutes, active energy and sleep". Line 17 can stay, since WHOOP and the web Shortcut do send workouts. Reopened for that one line.
- 2026-12-29 00:26 compliance_lead: 4628926 fixes privacy line 29. Everything now matches, so compliance accepts. The age-range sentence ("may ask") is fine to ship before 0037.
- 2026-12-29 00:46 verifier: DONE. rg '"workouts"' lib/native.ts matches nothing; requestAuthorization reads exerciseTime, calories and sleep and writes dietaryWater. NSHealthShareUsageDescription, the native card blurb (page.tsx PROVIDERS) and privacy line 29 all list exercise minutes, active energy and sleep, so they match. syncHealthKit still sums exerciseTime and calories plus sleep. tsc and eslint were clean at d6c3d1b. The on-device goal raise needs Jack's phone (same item as 0016).
