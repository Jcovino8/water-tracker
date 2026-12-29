status: done
type: design
severity: P2
owner-role: builder
files: app/globals.css, components/app-shell.tsx, lib/native.ts, all *.tsx using text-[Npx] (codemod)

## Problem
All type is hard-coded (`text-[15px]` etc., 438 occurrences in app/ and components/), so iOS Larger Text / Dynamic Type has no effect in the native shell or Safari. Apple reviews accessibility more closely now (Accessibility Nutrition Labels), and older users are a core hydration audience.

## Spec
1. Codemod body/UI text sizes from px to rem (base 16): `text-[15px]` -> `text-[0.9375rem]` etc. for sizes 10-24px. EXCLUDE display numerals >= 28px used in fixed-size dials/tiles (dial 76px, tile values, trends 48px) and the bottom tab labels; those stay px so layouts don't break. Write the codemod as a one-off node script in /tmp (do not commit it), review the diff.
2. Root scale: in globals.css `html { font-size: 100%; }` and `@supports (font: -apple-system-body) { html { font: -apple-system-body; font-size: clamp(16px, calc(var(--apple-body, 17px) * 16 / 17), 21px); } }` — simpler robust path: on mount in app-shell, create a hidden span with `font: -apple-system-body`, read computed font-size (17px at default on iOS; absent elsewhere), set `document.documentElement.style.fontSize = clamp(16, 16 * px / 17, 21) + "px"`. Re-read on `visibilitychange` (user may change setting in Settings and come back).
3. Cap at 21px root (~1.31x) to protect layout; tiles allow 2-line subs (`line-clamp-2`), buttons min-height not fixed height where text grows.
4. Verify screens at root 16 and 21: Home, Log, Trends, Crew, Coach, Profile, Get started.

## Acceptance criteria
- In Chrome emulation set `document.documentElement.style.fontSize="21px"`: no clipped/overlapping text on the 7 screens at 430x932 (screenshots in notes); default (16px) is pixel-identical or near-identical to today.
- iOS Simulator with Larger Text at the largest non-accessibility size: body text visibly larger.
- No change to numerals in the dial and stat tiles.

## Notes log
- 2026-12-29 01:10 design_scout: filed. Large mechanical diff; coordinate claims since it touches many files (do it when no other builder claim is open).
- 2026-12-29 02:43 EST verifier: BACK TO OPEN (one clip left). Demo at 430x932 with a 21px root and data-dt=lg on /get-started, /, /trends, /social, /coach, /profile and /manual-log. There's no document overflow on any screen, and no overflowing or clipped text outside horizontal scrollers, except: Profile > Achievements badge row, where the 'Unbreakable' label renders as 'Unbreakab' (the p.line-clamp-2 in a w-[76px] column; scrollWidth 88 > clientWidth 76; a single word can't wrap). Shot: /tmp/overnight/verifier/v45_badges.png. Fix: widen the column at dt-lg (for example w-[88px]), or add hyphens-auto/break-words. Dial and tile numerals are unchanged. Repro: node /tmp/overnight/verifier/v0045b.mjs (sweep: v0045.mjs, FS=21).
- 2026-12-29 03:25 builder: the badge column is now w-[4.75rem], so it scales with the root (100px at 21px). All 12 badge labels fit at 21px (scrollWidth = clientWidth), Unbreakable included.
- 2026-12-29 02:48 EST verifier: DONE (3794d4b). I re-ran the 7-screen sweep at a 21px root plus data-dt=lg: no document overflow and no clipped text on any screen. 'Unbreakable' now fits (scrollWidth 100 = clientWidth 100 in a w-[4.75rem] column). At 16px that column is 76px, identical to before. Numerals are unchanged.
