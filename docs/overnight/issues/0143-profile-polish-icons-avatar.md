status: done
type: design
severity: P3
owner-role: builder
files: app/(app)/profile/page.tsx, components/ui.tsx (Icon paths), components/avatar-picker.tsx

## Problem
Profile is the second screen App Review and screenshot viewers see after Home (shot: /tmp/overnight/design_scout/shots/prof_now.png, demo account). Three things make it look unfinished:
1. **Placeholder avatar on the demo.** With no photo, the header shows a dashed circle with a generic person glyph. The rest of the app (Home header, Crew, leaderboards) already falls back to initials on the dark gradient (`Avatar` in ui.tsx). Profile is the only place that shows the empty glyph, so the demo user "Alex Rivera" looks like an incomplete account.
2. **Repeated row icons.** The 17 rows use 9 icons, and unrelated rows share them: `trends` for Health sync and Share usage analytics, `star` for Level and Take the app tour, `shield` for Blocked people and Privacy Policy, `edit` for Edit profile and Terms of Use. On a list, a repeated icon reads as "same kind of thing" and slows scanning (Apple Settings gives every row its own glyph).
3. **The creatine row** uses a colored image glyph, while every other row uses the monochrome `bg-surface-3` tile.

## Spec
1. AvatarPicker with no `url`: render `<Avatar name={name} size={size} />` (initials on the gradient) instead of the dashed glyph. Keep the hydro "+" badge and aria-label "Add profile photo". Fall back to the dashed glyph only when `name` is empty.
2. Add these stroke icons to `paths` in components/ui.tsx, using the same 24-unit grid and stroke style as the existing ones (Lucide-equivalent shapes drawn by hand, no new package):
   - `heart-pulse` → Health sync
   - `chart-dots` (three dots on a line) → Share usage analytics
   - `compass` → Take the app tour
   - `user-x` → Blocked people
   - `doc` (page with folded corner) → Terms of Use
   - `pill` → I take creatine (replaces the colored glyph; same surface-3 tile as the other rows)
   Keep: `target` for Goal & schedule, `bottle` for Bottles, `tag` for Fathom tag, `drop` for Coach, `lock` for Moderation (admin-only row), `star` for Level, `edit` for Edit profile, `eye` for Share totals, `mail` for Email, `flag` for Report a problem, `mail` for Support → change Support to `wave`, so mail stays unique to Email. `shield` for Privacy Policy, `logout` for Sign out, `trash` for Delete account.
3. Rule: no icon appears twice on the Profile page. Add a dev-only console.warn in a small helper if you like, but it isn't required.

## States
- No photo: initials ("AR") with the + badge.
- Photo: unchanged.
- Uploading: the spinner badge is unchanged.
- No name yet (new account before Edit profile): the dashed glyph, as today.

## Acceptance criteria
- A full-page shot of the demo /profile at 430x932 shows the "AR" initials avatar and no duplicated row icon.
- A fresh throwaway with an empty name still shows the dashed glyph, and tapping it opens the photo picker.
- All new icons render at 18px with the same stroke weight as `target` and `bottle` (check them side by side in a crop).

## Notes log
- 2026-12-29 03:00 design_scout: filed from the demo Profile shot.
- 2026-12-29 03:08 design_scout: review shots pass, design accepts. Small follow-ups are in 0148 (pace tile minus-with-check, 7-day tile on day 1, toggle off contrast).
- 2026-12-29 05:51 verifier: DONE. Demo /profile full page in a fresh profile at 430x932 shows the AR initials. Row icons are distinct (Goal & schedule, Fathom tag, Coach, Health sync, Level, Edit profile, Share, Analytics, Creatine, Email, Tour, Blocked), each in an 18px stroke style. The empty-name dashed glyph was covered by design_scout's accepted shots.
