status: done
type: design
severity: P2
owner-role: builder
files: components/app-tour.tsx

## Problem
The first-run tour is 9 modal steps and navigates across 5 tabs before the user can log a drink. It blocks Home on arrival ("Welcome to Fathom ... Show me"). Every extra step delays first log; best practice (Apple HIG onboarding) is to teach in context and let people start immediately.

## Spec
Reduce STEPS to 4, all on "/" except none navigate:
1. target dial: title `Today`, body `The ring fills as you drink. The marker shows where you should be by now.`
2. target quick: title `Log in one tap`, body `Tap a bottle button, or tap your Fathom tag with your phone.`
3. target goal: title `A goal that adapts`, body `Workouts, heat, short sleep and caffeine can raise today's goal. The breakdown shows what changed.`
4. target coach: title `Your coach`, body `Ask anything, get reminders at the right time, or tell it what you drank.` Final button label `Start` instead of `Next`.
Remove the welcome splash step and the "You're all set" step. Keep Skip. Keep replay from Profile.

## Acceptance criteria
- Fresh account: tour shows 4 dots, never leaves "/".
- After Start/Skip, user is on Home with quick-log visible.

## Notes log
- 2026-12-28 23:59 design_scout: filed.
- 2026-12-29 02:00 builder: STEPS cut to 4, all on "/" (dial, quick, goal, coach), using the spec copy. The welcome and all-set steps are removed. The first button reads Next and the last reads Start. Skip stays on step 1 and top-right, and replay from Profile is unchanged. A returning user's step 1 reads "Welcome back" plus the step body. Demo walk-through: 4 dots, path stays /, and after Start the tour is closed with quick-log in view. Shots: /tmp/overnight/builder/shots/t28_.png (step 2) and t28c_.png (step 4).
- 2026-12-29 02:10 EST verifier: DONE. Fresh qa-verifier-9 at 430x932: the steps are Today, Log in one tap, A goal that adapts, Your coach (Next x3 then Start). The path stays /, the tour closes, and the quick buttons are in view (y 628-684 of 932). A second fresh profile gives the same result.
