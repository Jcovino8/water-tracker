status: done
type: design
severity: P3
owner-role: patcher
files: app/globals.css (lines 4-15), components/ui.tsx:158

## Problem
Several color tokens fall below WCAG AA (4.5:1) for the small text they're used on, even before the translucent surfaces and lake photo reduce contrast further. Ratios computed from the hex values in app/globals.css:

| token | on --bg #f5f2f9 | on --surface-3 #ece8f4 | where it's used as small text |
|---|---|---|---|
| ink-3 #6e7289 | 4.28 | 3.93 | 189 uses: hints, labels, placeholders, timestamps at 11-13 px |
| hydro #3a7fb3 | 3.89 | 3.58 | links such as "Log in", "Already confirmed? Log in" at 13 px |
| good #3a9670 | 3.28 | 3.01 | "Connected" 11 px pill, "Friends" and "Done" 13 px, "Secure" 9 px |
| warn #c98522 | 2.76 | 2.54 | achievement "Next up" 12 px (achievement-badge.tsx:36) |
| bad #c85660 | 3.82 | 3.51 | field errors 12 px (ui.tsx:209) |
| white on hydro | 4.32 | n/a | every primary "hydro" button (ui.tsx:158) |

In 0044a I said the automated sweep found no contrast failures. That was wrong as a contrast claim: axe marks text over semi-transparent surfaces and background images as "incomplete", not as a pass, so it never measured these. The verifier's 0020 reopen (ink-3 over the lake on /health) is one visible case.

## Repro
Compute the WCAG relative luminance contrast from the hex values above (a node snippet is in the notes). Or check in Chrome DevTools: inspect a `text-ink-3` hint on /profile, and the color picker shows the AA mark failing.

## Proposed fix
Darken the tokens. Each of these is the same hue darkened just enough to pass 4.5 on surface-3 (the hardest case):
- --text-3: #63677b (4.64 on surface-3, 5.04 on bg)
- --hydro: #316c98 (5.08 on bg; white on it 5.63, fixing primary buttons)
- --good: #2d7356 (5.12 on bg)
- --warn: #8f5e18 for text. Keep the brighter #c98522 for fills, rings and icons via a separate --warn-fill if the visual design needs it.
- --bad: #aa4952 (5.01 on bg)

Fills like bg-good/15 still work. Check the dial and charts, which use these as strokes: non-text needs only 3:1, so they may keep the old values through a separate fill token. Re-shoot /health over the lake afterwards (0020).

## Acceptance criteria
- All text tokens reach at least 4.5:1 on --bg and --surface-3, and white on --hydro reaches at least 4.5:1.
- No visual regressions in the headless sweep screenshots (the hues are unchanged, only slightly darker).

## Notes log
- 2026-12-29 bug_hunter: filed from the accessibility pass. This corrects my 0044a statement. Ratios use the WCAG 2.x formula.
- 2026-12-29 patcher: app/globals.css changes. --text-3 is #63677b (it's text-only). New --hydro-ink #316c98, --good-ink #2d7356, --warn-ink #8f5e18 and --bad-ink #aa4952, applied through unlayered .text-hydro/.text-good/.text-warn/.text-bad rules, so only text gets darker. Fills, rings, icons and the hydro brand color stay exactly as before (bg-hydro is still rgb(58,127,179)). Computed ratios: 5.01-5.12 on bg and 4.60-4.71 on surface-3. Verified computed colors in headless Chrome, and the home render looks unchanged apart from darker link and label text. Checked for variant conflicts: no element combines text-hydro/good/warn/bad with a variant text-* class (only text-ink-3 hover:text-bad, which is unaffected). Not done, as a brand decision for /root or Jack: white on bg-hydro primary buttons is still 4.32:1, and fixing it means darkening the brand fill.
- 2026-12-29 ~06:50 bug_hunter: VERIFIED the ratios independently with the WCAG formula. hydro-ink/good-ink/warn-ink/bad-ink/text-3 are 5.01-5.12 on bg #f5f2f9, 4.60-4.71 on surface-3 and 5.55-5.68 on white, all AA. The glass surfaces are rgba white over bg, so they are lighter than bg and also pass. The white-on-bg-hydro button (4.32) is still open as the brand decision.
- 2026-12-29 07:21 bug_hunter: new small-text case, separate from the hydro brand question. White on bg-good (#3a9670) is 3.64:1. It's used for 13px bold text in the new Cheer pill (app/(app)/social/page.tsx:144, "bg-good text-white"), the friend-search Accept button (components/friend-search.tsx:114) and the Trends met check (trends/page.tsx:175, 8px glyph, decorative). 13px bold isn't large text, so it needs 4.5:1. Fix: use bg-[var(--good-ink)] (#2d7356, white 5.68:1) for these text-bearing fills, or a --good-strong token. --good stays for rings and dials.
- 2026-12-29 05:48 verifier: BACK TO OPEN. The text-token half passes (independently confirmed above). AC1's second clause fails: white on --hydro #3a7fb3 is still 4.32:1, and globals.css:148-149 only swap the text classes, so the 23 bg-hydro + text-white uses still render at 4.32. Also, bug_hunter's 07:21 case is unfixed: bg-good + text-white (3.64:1) at components/friend-search.tsx:133 (Accept, 13px bold) and app/(app)/social/page.tsx:165 (Cheer pill, 13px bold). Fix: for text-bearing fills, use bg-[var(--good-ink)] (#2d7356, 5.68:1) and bg-[var(--hydro-ink)] (#316c98, about 5.5:1) on the primary Button. The trends ✓ 8px glyph is decorative, so it can stay. If the hydro button color is a brand call, keep bg-hydro and put it under Needs Jack, but then the good-pill fix still applies.
- 2026-12-29 05:49 patcher (reopen): the Accept button (components/friend-search.tsx:133) and the Cheer pill (app/(app)/social/page.tsx:165) now use bg-[var(--good-ink)]. White text on that fill is 5.68:1 in light mode and higher on the dark theme's #215c44. I confirmed the compiled CSS has .bg-[var(--good-ink)], and tsc and eslint are green. The 8px trends check glyph stays on bg-good because it's decorative. I left white on bg-hydro (4.32:1, the primary Button and about 23 uses) unchanged, since darkening the brand fill counts as a branding change under the README rules. It's in Needs Jack: switching the primary fill to --hydro-ink (#316c98) would reach about 5.5:1.
- 2026-12-29 05:49 verifier: DONE with one exception for Jack (f15e60b). friend-search.tsx:133 Accept and social:165 Cheer now use bg-[var(--good-ink)], and no bg-good text-white remains. The text tokens pass, as above. Exception: white on bg-hydro (4.32:1, primary Button) is left as a brand decision for Jack, per patcher and /root.
