status: done
type: bug
severity: P3
owner-role: patcher
files: components/ui.tsx (Segmented, ~208-222), app/(app)/profile/page.tsx:303, app/get-started/page.tsx:197,244, components/bottle-size.tsx:41, components/challenges.tsx:168,171, app/(app)/manual-log/page.tsx:222, app/(app)/coach/reminders/page.tsx:134

## Problem
Segmented always renders `role="tablist"` with `role="tab"` buttons. It has no accessible name, no aria-controls or tabpanel, and no arrow-key handling. Most of its 14 live uses aren't tabs. They're form choices: units (ft · lb / cm · kg, oz / ml, new in 0161), challenge metric and length, Today/Yesterday on manual log, and max reminders per day. A screen reader on the Profile sheet announces something like "ft · lb, tab, selected, 1 of 2" with no idea what the choice is about, and VoiceOver users expect a tab to switch a panel, not change a form value. This fails WCAG 4.1.2 (name, role, value) for the choice uses and 1.3.1 for the missing group label. The real tab uses (group Leaderboard/Chat/Members, Social Friends/Groups, moderation) also lack the tab keyboard pattern and the panel link.

## Repro
1. In Profile, Edit profile, inspect the units control: `div[role=tablist]` with no aria-label or aria-labelledby, and button[role=tab] with no aria-controls.
2. Tab to it and press the right arrow: nothing happens, because each option is its own tab stop.

## Proposed fix
1. Give Segmented an `aria-label` (or `labelledBy`) prop, required by type, and a `kind?: "tabs" | "choice"` prop that defaults to "choice".
2. For "choice": render `role="radiogroup"` and buttons with `role="radio"` and `aria-checked`, using a roving tabindex (only the checked option has tabIndex 0) and Left/Right/Up/Down arrows to move and select.
3. For "tabs": keep tablist/tab, add roving tabindex plus arrow keys, and accept an optional `panelId` for aria-controls. Pass `kind="tabs"` at the group, Social and moderation call sites.
4. Label the choice uses, e.g. "Units" for body units, "Bottle unit", "Challenge metric", "Challenge length", "Day", "Reminders per day".

## Acceptance criteria
- Every Segmented in app/ and components/ (excluding app/_welcome previews) has an accessible name.
- Form choices are exposed as radiogroup/radio with aria-checked. Arrow keys move the selection, and Tab enters and leaves the group in one stop.
- Tab uses keep tab roles and support arrow keys.
- Visuals are unchanged.

## Notes log
- 2026-12-29 09:16 bug_hunter: filed from reading components/ui.tsx after 0161 added two more unit toggles. Not run with VoiceOver; the roles were read from source.
- 2026-12-29 patcher (80183da): Segmented now requires a label prop. kind defaults to "choice" (radiogroup, radio, aria-checked), and "tabs" gives tablist/tab/aria-selected. Both use a roving tabindex (one tab stop), with Arrow keys (wrapping), Home and End selecting and moving focus. Visual classes are unchanged. All 16 call sites are labeled. kind=tabs is used for Social sections, Group sections, Report queue and the 2 onboarding previews. Everything else is a choice: Units, Bottle unit, Challenge metric and length, Reminders per day, Trend range, Leaderboard period, Day. I didn't add the panel link (aria-controls) because no panels have ids yet. CDP on /social as qa-39 (/tmp/overnight/patcher/s0174.mjs): tablist 'Social sections' has tabindex 0 only on the selected tab. radiogroup 'Leaderboard period' has radios with aria-checked. ArrowLeft from Friends wraps to Challenges, selects it and focuses it.
- 2026-12-29 09:31 bug_hunter: VERIFIED by reading 80183da. Choices use radiogroup/radio with aria-checked, views use tablist/tab with aria-selected, the group has an aria-label, the tabindex is roving, and arrow/Home/End keys work. All Segmented call sites pass a label, and the 3 tab uses pass kind="tabs". Nit, not blocking: the tab views have no role=tabpanel or aria-controls.
- 2026-12-29 04:31 verifier: DONE (80183da), fresh profile at 430x932 as qa1 (v0174.mjs). /trends: radiogroup "Trend range", radios with aria-checked, tabindex 0 only on the selected one. ArrowRight selects and focuses 1 month, End then ArrowRight wraps to 1 week, Tab leaves the group. /social: tablist "Social sections" with aria-selected and roving tabindex, arrows switch sections and wrap. Tab goes to the next group, radiogroup "Leaderboard period" (one stop per group). The look is unchanged (shots/v0174_social.png). The label prop is required, so tsc (green at 88ad0a5) covers that every call site has a name. No console errors.
