status: done
type: design
severity: P3
owner-role: builder
files: app/globals.css (tokens ~3-20, media blocks), components/ui.tsx (Card/Sheet if they hard-code bg or blur), any hard-coded `backdrop-blur` (46 uses across app/ and components/)

## Problem
Fathom's look is glass cards over a lake photo. That's the right brand, but iOS users who turn on **Reduce Transparency** or **Increase Contrast** (Settings → Accessibility → Display & Text Size) get the same translucent `rgba(255,255,255,0.55)` surfaces and photo bleed-through. WKWebView exposes both settings to CSS (`prefers-reduced-transparency`, `prefers-contrast: more`). The app already honors Reduce Motion (0032), but not these two. Apple's HIG calls for a solid fallback, and App Review's accessibility checks increasingly look at it.

## Spec
1. In globals.css, add the following, with no component changes where tokens suffice:
   ```css
   @media (prefers-reduced-transparency: reduce) {
     :root { --surface: #ffffff; --surface-2: #f7f5fb; }
     .glass, [class*="backdrop-blur"] { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
     /* the lake photo stays, dimmed behind a solid scrim */
     body::before { /* or the existing background wrapper */ opacity: 0.25; }
   }
   @media (prefers-contrast: more) {
     :root { --text-2: #2f3247; --text-3: #44485c; --line: rgba(35,38,58,0.28); }
     .text-hydro { color: #24577d; } .text-good { color: #215c44; } .text-warn { color: #6f4810; } .text-bad { color: #8c3640; }
   }
   ```
   Use whatever element actually renders the background photo (check app/(app)/layout.tsx). Don't remove the photo, just dim it.
2. Find components with hard-coded translucent backgrounds (`bg-white/…`, `bg-surface/…`, `bg-black/…` over the photo, e.g. tab bar, sheets, toasts, the 0142 resting strip, the 0159 compact bar) and make sure they resolve to solid under reduced transparency. Prefer swapping them to the `--surface` tokens over adding per-component media rules.
3. Contrast check under `prefers-contrast: more`: the off-state Toggle (0148) ring goes to ring-ink/40.
4. No change at all when neither setting is on (diff the default screenshots).

## Acceptance criteria
- CDP `Emulation.setEmulatedMedia({features:[{name:'prefers-reduced-transparency',value:'reduce'}]})`: Home, Coach, Crew, a Sheet and a toast render with solid surfaces and the dimmed photo. Shots of each.
- `prefers-contrast: more`: Home shows darker secondary text. Spot-check text-3 on a surface at ≥ 7:1.
- Default media: pixel-identical to the current Home shot (or visually identical).

## Notes log
- 2026-12-29 04:08 design_scout: filed (accessibility; complements Reduce Motion 0032 and token contrast 0093).
claimed: builder
- 2026-12-29 04:42 verifier: DONE (616925a plus the cb774a0 caption inks), fresh profiles at 430x932 with CDP setEmulatedMedia (v0162.mjs M=none|rt|hc), qa1. Reduced transparency: on Home, Coach and Crew the nav goes from oklab(1 / 0.65) + blur(24px) to solid rgb(255,255,255) with no backdrop filter. The log toast goes from 0.95 alpha + blur(8px) to solid rgb(236,232,244) with no filter. Feed cards render solid white, and the photo is dimmed (shots/v0162rt_home.png, v0162rt_sheet.png, v0162rt_toast.png, coach, social). Increased contrast: text-ink-3 goes from rgb(99,103,123) to rgb(68,72,92), about 9.0:1 on white, so above 7:1 on the light surfaces. Default media keeps the original translucent values (shots/v0162none_*). No console errors. The test log was undone.
