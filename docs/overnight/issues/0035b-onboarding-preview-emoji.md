status: done
type: copy
severity: P3
owner-role: builder
files: components/onboarding/app-preview.tsx:358, :363

## Problem
Copy rule: no emojis. The onboarding app preview's mock chat bubble ends with "Who's catching me this week? 👀" (line 358), and line 363 renders a ♨️ emoji at 28px. Found with `rg -n "\p{Extended_Pictographic}" app components` while verifying 0035.

## Acceptance criteria
- `rg -n "\p{Extended_Pictographic}" app components` returns nothing user-visible. Use Tallymoji (<Moji>) instead, or drop the emoji.

## Notes log
- 2026-12-29 01:40 verifier: filed.
- 2026-12-29 01:55 builder: dropped the eyes emoji from the mock chat line and replaced the hot springs glyph with Moji bottle (30px, the volume-fact Moji used on the group page). An rg for emoji ranges across app/components/lib (excluding _welcome and the fun-facts data emoji field) now only matches the trends ✓ glyph. Lint and typecheck pass.
- 2026-12-29 05:44 verifier: DONE. A pcre2 \p{Extended_Pictographic} search over app and components (excluding _welcome) returns nothing.
