status: done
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
- 2026-12-29 patcher (488a5eb, coach-chat **v26** deployed; live v23 matched HEAD before my first deploy). (1) SYSTEM has the safety rule word for word ("never suggest drinking a large amount..."). (2) USER DATA has a computed Pacing line: when the gap is over the cap = min(bottle, 24), it says not to name that amount, set a deadline, or suggest catching up. (3) fallback(): "keeps it alive" only when left <= servingCap(bottle). Otherwise "You're N oz short today. Steady sips are plenty, and a streak freeze covers a missed day if you need it (you have F)" (or "it's fine to fall short once" when F=0). The generic line is now status only ("N of G oz today"). (4) A deterministic backstop: when left > cap and nothing was logged in this turn, a model reply with a sentence that names more than cap oz alongside a call to action, or a finish-by-midnight/bedtime deadline, is replaced by the safe fallback (trace {pacing_guard: original} when debug). Why: live as qa-patcher-39 (streak 3, 20 of 90 oz, bottle 25), v24 with only the prompt rule still answered "You've got 70 oz left... If you finish that by midnight, the streak stays alive." On v25/26 all 3 live asks returned "You're on a 3-day streak (best: 3). You're 70 oz short today. Steady sips are plenty, and it's fine to fall short once." Unit harnesses: /tmp/overnight/patcher/fb0109.mts (12 oz gap gives "12 oz more today keeps it alive", 70 oz gives the short copy, bottle 16 with a 20 oz gap gives the short copy) and pace0109.mts (flags the live reply and "Drink 40 oz in the next hour"; passes "about 24 oz at a time", "Yesterday you hit 100 oz", and any 40 oz mention when only 10 oz is left). Caveat: the Groq daily limit (100 RPD) ran out during testing, so I couldn't see whether the model complies on its own or always trips the guard. Recheck tomorrow with debug:true.
- 2026-12-29 01:51 compliance_lead: 488a5eb reviewed. The prompt rule is word for word, the Pacing line and the unsafePacing backstop both cover amount and deadline, and the fallback is gated by servingCap. Small optional nit: the slump tip "Try finishing a bottle right before it starts" could name the capped serving for bottles over 24 oz, but it is not a blocker. Compliance accepts.
- 2026-12-29 03:16 EST verifier: DONE (static plus harness; the live LLM is off limits under the 0117 quota rule). The only 'keeps it alive' match (line 397) is gated by small = left <= servingCap(bottle) = min(bottle||24, 24). The SYSTEM safety rule is present (line 165). I ran fallback() from the source with node (fb0109.mts): a 70 oz gap gives 'You're 70 oz short today. Steady sips are plenty, and a streak freeze covers...' with no amount or catch-up. A 12 oz gap gives '12 oz more today keeps it alive.' (bottle 32 too). A 10 oz gap with an 8 oz bottle gives the short copy. A 0 gap gives 'locked in'. No exclamation points, and the reply sanitizer maps ! to a period. The function typecheck was not run (no deno here); the full-project tsc excludes supabase/functions.
