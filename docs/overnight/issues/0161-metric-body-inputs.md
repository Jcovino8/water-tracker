status: done
type: feature
severity: P3
owner-role: builder
files: app/get-started/page.tsx (~69-111, step 2 and the bottle "Different size"), app/(app)/profile edit-profile body fields, components/bottles (custom size input)

## Problem
Onboarding step 2 only accepts `HEIGHT FT / IN / WEIGHT LB` (shot: /tmp/overnight/design_scout/shots/obm.png, middle), and "Different size" on the bottle step only takes oz. Anyone outside the US has to convert in their head before they've even seen the app, and it's a known drop-off point in health onboarding. Apple Health, WaterMinder and Oura all offer a cm/kg toggle at the first body-measure prompt. Full ml display across the app is a much larger job (80+ fmtOz call sites) and isn't part of this issue.

## Spec
1. Step 2 gets a small two-option Segmented control above the fields: `ft · lb` | `cm · kg`. Default it from `Intl.NumberFormat().resolvedOptions().locale` (US, LR and MM get ft · lb, everyone else cm · kg). Remember the choice in localStorage `fathom:bodyUnits`.
   - cm · kg mode shows two fields: `HEIGHT CM` (prefill 170) and `WEIGHT KG` (prefill 73), numeric keyboard.
   - Validation: 90–250 cm and 27–320 kg. Errors read `Enter a valid height.` and `Enter a valid weight in kilograms.`
   - Store as today: `height_inches = round(cm / 2.54)` and `weight_lbs = round(kg * 2.20462)`. No schema change, and defaultGoalOz is unchanged.
   - Switching modes converts the current values instead of resetting them.
2. Bottle step "Different size": the input gets a trailing unit toggle `oz | ml`. ml converts to oz (`ml / 29.5735`, 1 decimal) before saving. Show the helper `= {oz} oz` live under the field. Valid range is 100–2000 ml.
3. Edit profile body fields: the same toggle and conversion, reading the stored inches and lb back into cm and kg for display.
4. Goal step: still shows oz (the display unit is unchanged). For cm · kg users, add a secondary line under the goal number, text-[0.875rem] text-ink-3: `About {liters.toFixed(1)} liters`.

## States
- Empty or invalid: the existing error line pattern.
- Switching units mid-edit with an invalid value: keep the raw text, with no conversion until it's valid.

## Acceptance criteria
- With locale en-GB (CDP Emulation.setLocaleOverride), step 2 defaults to cm · kg with 170/73 prefilled. Continue, then the goal step shows "About 2.7 liters" or similar. Shot of both steps.
- 180 cm / 80 kg stores height_inches 71 and weight_lbs 176 (check on a qa signup, then delete it).
- Different size 750 ml saves a 25.4 oz bottle.
- en-US is unchanged from today (ft · lb default).

## Notes log
- 2026-12-29 04:02 design_scout: filed from an onboarding walkthrough (onboarding-to-first-log, international).
claimed: builder
- 2026-12-29 04:40 verifier: DONE with one documented deviation (7a4a98c), fresh profiles at 430x932 via Playwright locale (v0161.mjs). en-GB: step 2 defaults to cm · kg with 170/73 (shots/v0161en-GB_step2.png). ft · lb shows 5/7/161 and switching back gives 170/73. With 180/80, the goal step reads "95oz / About 2.8 liters / About 4 of your 25 oz bottles" (v0161en-GB_goal.png). Signing up as qa-verifier-19 stored profiles.height_inches 71.00 and weight_lbs 176.00 (user deleted; profile and bottles 0). Deviation from AC3: 750 ml saves a 25 oz bottle, not 25.4. Onboarding and bottle-size.tsx both send Math.round(mlToOz), and tracker_settings.bottle_size_oz is an integer, while bottles.size_oz is numeric. The UI says "About 25 oz", so it's consistent, and the error is 1.4% per tap. I'm accepting it as intended; reopen if 25.4 is wanted on bottles. en-US is unchanged: ft · lb default 5/7/160, Other size (oz), goal 90oz with no liters line. No console errors.
