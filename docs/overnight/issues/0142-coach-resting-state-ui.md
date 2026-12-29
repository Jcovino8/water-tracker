status: done
type: design
severity: P2
owner-role: builder
files: app/(app)/coach/page.tsx, lib/tally.ts (askCoach return already has ai)

## Problem
When the Groq quota is out (0117), coach-chat returns `ai:false` with a deterministic stats reply ("You're at 12 of 90 oz today. Streak: 3 days..."). The coach page ignores `ai`. The canned reply looks like a normal coach message, so a user who asked something specific ("Should I drink more before my run?") gets an unrelated stats line, with no hint why. Each retry looks the same, and the coach comes across as broken or dim. Oura and Apple Fitness label degraded or offline insights instead of passing them off as normal output.

## Spec
1. `send()` reads `ai` from askCoach. Keep `resting` in page state, set to true when the last reply had `ai === false` and false when it had `ai === true`.
2. A reply with ai:false gets a caption under the bubble, left-aligned, text-[0.75rem] text-ink-3, with no icon:
   `Quick answer from your stats`
   Session-only. Replies loaded from history don't need it.
3. While `resting` is true, a glass strip sits directly above the composer (not a modal, and not dismissable, since it clears itself):
   Title (text-[0.875rem] font-semibold): `The coach is resting`
   Body (text-[0.8125rem] text-ink-2): `Full replies are back later today. Your stats, streak and reminders still work.`
   Right side, a text button linking to `/`: `Log on Today`
   Use Moji `moon` at 22px on the left.
4. While resting, hide the suggested starter chips (0026). They invite more questions that will only get the same canned line.
5. The composer stays enabled. Sending while resting still works and returns the fallback.
6. No copy promises a time ("in a few seconds", "in an hour"). No exclamation points.

## States
- Normal (ai:true): no caption, no strip, chips shown.
- Resting: caption on each fallback reply, strip above the composer, no chips.
- Recovery: the next ai:true reply removes the strip and brings the chips back. Earlier fallback captions stay on their bubbles.
- Error (thrown): unchanged, the existing error path.

## Testing
Don't call the live coach (the Groq directive from /root, 01:52). Mock it locally: in dev only, `?mockCoach=resting` makes askCoach resolve `{reply:"You're at 12 of 90 oz today. Streak: 3 days.", ai:false}` without a network call. Or stub it in a CDP run by overriding `window.fetch` for `/functions/v1/coach-chat`. Remove or gate the mock to `process.env.NODE_ENV !== "production"`.

## Acceptance criteria
- With a mocked ai:false reply at 430x932, the caption shows under the reply, the strip sits above the composer without covering the last message (the list gets bottom padding), and the chips are hidden. Take a screenshot.
- A mocked ai:true reply afterwards removes the strip. Take a screenshot.
- The strip works at Dynamic Type XL (text-[1.25x]) without clipping.
- VoiceOver reads the strip as one group: "The coach is resting. Full replies are back later today..."

## Notes log
- 2026-12-29 02:55 design_scout: filed. Related: 0117 verifier note (b), where a log-like message during quota-out gets only stats. That's server-side and belongs to patcher, not this issue.
- 2026-12-29 03:08 design_scout: review shots pass, design accepts. Small follow-ups are in 0148 (pace tile minus-with-check, 7-day tile on day 1, toggle off contrast).
- 2026-12-29 03:34 EST verifier: DONE (v0142.mjs, 2 fresh-profile runs as qa6, with builder's preRest.js mocking coach-chat and consent; no live coach). After 5 mocked ai:false replies, each reply has the caption 'Quick answer from your stats', the strip is visible, the chips are hidden (0 'Suggested questions' groups), and when scrolled to the bottom the last reply ends at y=590 with the strip starting at 640 (not covered). After setting __ai=true and sending, the strip is gone and the chips are back. At a 20px root (1.25x), the strip wraps to 3 lines with no clipped descendants, and the last reply ends at 537 vs the strip at 592 (shot v0142xl_rest.png). The group aria-label reads 'The coach is resting. Full replies are back later today. Your stats, streak and reminders still work.' with inner text aria-hidden and 'Log on Today' as a separate link. No console errors.
