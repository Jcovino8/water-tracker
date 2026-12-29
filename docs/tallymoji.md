# Tallymoji

As of 2026-12-29 the app draws Tallymoji Mono (`components/tallymoji-mono.tsx`): black outlines, white fills, one solid black accent, so icons read on the busy backgrounds. The AI sparkle, the leader crown and achievement badges stay in color (`ALWAYS_COLOR` and the `color` prop). Switch the whole app back with `MOJI_STYLE = "color"` in `components/tallymoji.tsx`. Drinks have their own glyphs: drop, sparkling, salt, sports, tea, coffee, milk, juice, soda, energy.

Tally's custom emoji set (`components/tallymoji.tsx`). Use `<Moji name="flame" size={24} />`; pass `gray` for locked or empty states.

## Design rules
- 32 × 32 grid, 2-unit safe margin, rounded geometry, no outlines.
- Each glyph: a gradient body (light top-left to saturated bottom-right), one white highlight at ~38% opacity in the top-left, and at most one dark detail.
- Colors come from the app palette: hydro cyan, good green, warn amber, bad red, plus gold for rewards and lavender for night.
- Must read clearly at 16 px. Line icons (`<Icon>`) stay for navigation and controls; Tallymoji is for meaning and emotion.

## Where each one is used
| Moji | Meaning | Used in |
|---|---|---|
| drop | water logged | Activity rows, empty Today, First Sip badge, intro badges |
| tap | bottle tap | NFC activity rows, Tap In badge, tap screen |
| bottle | your bottle | Log chip, Bottles list and empty state, 1,000 oz badge |
| bolt | electrolytes | Supplement chips and activity badges |
| flame | streak | Today streak tile (gray at 0), On a Roll badge |
| party | goal hit | Pace tile when goal complete, tap screen when goal reached |
| rocket / check / hourglass | ahead / on pace / behind | Pace tile, plan checkpoints, Trends insight |
| sunrise / moon | before / after drinking window | Pace tile |
| up / down | trend direction | Trends change pill (replaced ▲ ▼) |
| check | success | Toasts, plan checkpoints, intro (replaced ✓) |
| crown | leader | #1 on the leaderboard, Unbreakable badge |
| crew | friends | Crew empty states |
| star, target, trophy, hundred, wave, calendar, sparkle | achievements | Achievement badges, Trends insights |
| lock | locked / not yours | Locked badges, "Not your bottle" tap screen |
| shield | security | Bottle pairing explainer |
