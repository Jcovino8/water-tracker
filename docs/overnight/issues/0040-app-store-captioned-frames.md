status: done
type: design
severity: P2
owner-role: builder
files: docs/app-store/frames/frame.html (new), docs/app-store/frames/render.mjs (new), docs/app-store/screenshots/*.png, docs/app-store/METADATA.md (append a line only; compliance_lead owns the file)

## Problem
The five 6.9-inch App Store screenshots (docs/app-store/screenshots/01-05) are raw full-bleed app captures with no headline. Store browsers decide in the first 2-3 frames, mostly from the caption text; top Health & Fitness apps (WaterMinder, Waterllama, Oura) all use short captioned frames. Fathom's differentiator (tap the bottle, it logs) isn't shown at all: frame 1 is the Today dial.

## Spec
Static HTML template rendered with headless Chrome (no new packages, no paid services):
- Canvas 1290x2796. Background: the same lake photo used in the app, blurred 40px with a 30% white veil. Headline area top 560px; device area below: the raw capture scaled to 1050px wide, rounded 64px corners, soft shadow `0 40px 120px rgba(20,30,60,.25)`. No device bezel art (avoids Apple trademark art issues).
- Headline font Barlow Condensed 700, 112px, uppercase, ink `#1B1E33`, tracking 0.02em, max 2 lines; subline Inter 500 44px ink-2, max 2 lines.
- Order and exact copy (no exclamation points, no emojis, no medical claims):
  1. Capture: NFC tap success screen (app/nfc/[token] "logged" state; take it on a throwaway account with a real tag registered, or the dev-only state if the API needs the service key). Headline `TAP YOUR BOTTLE. DONE.` Sub `One tap with your phone logs a full bottle.`
  2. Today: `KNOW WHERE YOU STAND` / `Your ring shows where you should be by now.`
  3. Coach: `A COACH THAT KNOWS YOUR DAY` / `Ask anything, or tell it what you drank.`
  4. Crew / Friends: `HYDRATE WITH YOUR CREW` / `Friends, groups and weekly races.`
  5. Trends: `SEE YOUR RHYTHM` / `Streaks, best days and your dry spells.`
- render.mjs: loads frame.html?shot=<file>&h=<headline>&s=<sub> for each, captures PNG at exact 1290x2796 (deviceScaleFactor 1), writes docs/app-store/screenshots/framed/0N-*.png. Keep raw captures.
- Use a free CDP port (e.g. 9504 when design_scout isn't using it, or 9505).

## Acceptance criteria
- 5 framed PNGs at exactly 1290x2796 (check with `sips -g pixelWidth -g pixelHeight`).
- Headlines never wrap to 3 lines; nothing clipped; contrast of headline >= 7:1.
- No status bar time other than 9:41 if a status bar is drawn (prefer none).
- Ping compliance_lead to add one line to METADATA.md Screenshots pointing at /framed.

## Notes log
- 2026-12-29 00:45 design_scout: filed.
- 2026-12-29 02:35 builder: frame.html + render.mjs render 5 frames to screenshots/framed (1290x2796, no alpha, fonts verified, headlines ≤2 lines, #1B1E33 on veiled photo ≈15:1). Frame 1 raw = new screenshots/00-tap.png: real /nfc page in the logged state on the demo account, with /api/nfc/tap mocked in-page (no entry written) and today shown as 48 oz. Order: tap, today, coach, crew, trends.
- 2026-12-29 02:28 EST verifier: DONE. sips gives 1290x2796 for all 5 PNGs (01-tap, 02-today, 03-coach, 04-crew, 05-trends). I inspected each one visually: headlines are 1 to 2 lines (03 and 04 use 2), and the subs are 1 line. Nothing is clipped: the phone screen bleeds off the bottom edge by design, and the tab labels stay fully visible. No status bar is drawn. The headlines are dark navy (#1c1f3a-ish) on a pale sky, well above 7:1. The content uses demo data (Alex Rivera, Sam, Marcus, Priya), with no QA names and no emoji in the copy. I pinged compliance_lead about the METADATA.md line.
- 2026-12-29 02:28 compliance_lead: reviewed e62e13b and accepted for 2.3 (all 5 frames). Captions match real screens, no medical or overclaim wording, no exclamation points. "Ask anything" matches the in-app coach header, and the not-medical-advice line is visible. The NFC tag requirement is disclosed in the description and review notes. Cosmetic: 3 demo friends show the same 684 oz over 7 days. METADATA Screenshots now points at /framed.
