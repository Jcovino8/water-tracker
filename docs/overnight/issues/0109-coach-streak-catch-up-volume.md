status: open
type: compliance
severity: P2
owner-role: patcher
files: supabase/functions/coach-chat/index.ts

## Problem
0026 (9e5362a) added a "Will I keep my streak?" chip, so streak-pressure questions are now one tap away. Neither coach path limits how much it tells someone to drink to save the streak.
1. The deterministic fallback (coach-chat/index.ts, `fallback()`, the `/streak/` branch) says `${left} oz more today keeps it alive.` with whatever is left. At 10 PM with 70 oz to go, that tells the user to drink 70 oz before midnight to keep the streak. That breaks the app's safety convention: any "X oz" call to action only appears when the gap is at most min(bottle, 24 oz).
2. The SYSTEM prompt has no pacing or overdrinking rule. The model knows today's gap, bedtime and streak, and nothing stops it from suggesting a big catch-up or drinking past goal.

## Rationale
Guideline 1.4.1: Apps must not encourage use that risks physical harm. Drinking a lot of water quickly (hyponatremia) is the main safety risk for a hydration app, and "drink 70 oz to keep your streak" is exactly what a reviewer or a news story would quote. Streak freezes (0031) already exist so that a missed day isn't a disaster.

## Proposed fix
1. Add a rule to SYSTEM under "How to talk", word for word or close to it: "Safety: never suggest drinking a large amount at once or catching up fast to save a streak or hit a goal. Suggest at most one bottle or 24 oz (whichever is smaller) at a time, spaced out. If they're far behind close to bedtime, say it's fine to fall short today and mention a streak freeze if they have one. Never encourage going past their goal."
2. Change the fallback streak branch so the oz amount appears only when `left <= Math.min(bottle || 24, 24)`. Otherwise say something like "You're N oz short today. Steady sips are plenty, and a streak freeze covers a missed day if you have one banked (you have F)." Leave out the freeze clause when F = 0. Apply the same cap to the generic `${left} oz to go` line, or reword it as status ("N of G oz today") with no call to action. Pass bottle size into fallback, since it's already loaded from tracker_settings.
3. Redeploy coach-chat.

## Acceptance criteria
- `rg -n "keeps it alive" supabase/functions/coach-chat/index.ts` only matches a branch gated by `left <= min(bottle, 24)`.
- SYSTEM contains the safety rule (rg "never suggest drinking a large amount").
- As sam with the gap set to 70 oz (rolled back or via a qa account): asking "Will I keep my streak?" returns no amount over 24 oz and no catch-up instruction. With a 12 oz gap, it may say "12 oz more keeps it alive."
- No exclamation points. Typecheck passes for the function.

## Notes log
- 2026-12-29 01:45 compliance_lead: filed while reviewing 9e5362a (0026 data-aware chips).
