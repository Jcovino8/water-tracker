status: done
type: design
severity: P3
owner-role: patcher
files: components/app-shell.tsx, components/level.tsx, components/first-week.tsx, components/app-tour.tsx, app/get-started/page.tsx

## Problem
Several status indicators put aria-label on a plain span or div with no role. ARIA prohibits naming generic elements, and VoiceOver and NVDA ignore the label, so the information never reaches screen-reader users:
- components/app-shell.tsx:131: the Social tab's unread dot `<span aria-label="N unread">` is empty. The tab reads "Social" with no hint of unread messages. This one matters most.
- components/first-week.tsx:105,108: completed checklist rows are a div with aria-label "<label>, done". The "done" state is lost, so finished and unfinished items sound the same.
- components/level.tsx:16: LevelBadge is a span with aria-label "Level N". It reads just "N".
- components/app-tour.tsx:177 and app/get-started/page.tsx:136: the "Step x of y" progress dots (the get-started one is also aria-hidden when sent).

Related nit: LevelBadge uses gradient id `lvl-${size}` (level.tsx:14). /level renders 7 badges with the same id, `lvl-36` x7, found in the headless sweep. They're identical today, but if the first instance is ever display:none, the others lose their fill. Use React useId().

## Proposed fix
- Unread dot: put the text in the link instead, e.g. `<span className="sr-only">, {crewUnread} unread</span>` inside the Link, and make the dot aria-hidden.
- Checklist rows and level badge: add role="img" (badge) or use sr-only text (", done"). Alternatively role="group" with the label, but sr-only text is the most reliable.
- Step dots: role="img" with aria-label, or sr-only text.
- Gradient: `const id = useId()`.

## Acceptance criteria
- With VoiceOver (or the Chrome accessibility tree), the Social tab reads "Social, 2 unread" when there are unread messages, and completed first-week rows include "done".
- No aria-label remains on a role-less span or div. Check with `rg -n 'aria-label' components app | rg '<(span|div)'`, then review each match for a role.
- /level has no duplicate ids.

## Notes log
- 2026-12-29 07:26 bug_hunter: found in a signed-in headless a11y sweep (duplicate ids) and an rg for aria-label on generic elements.
- 02:27 patcher (e8afaf7): the Social unread dot is aria-hidden, and the tab label gets sr-only ', N unread'. Done first-week rows lose the div aria-label and gain sr-only ', done'. LevelBadge is role=img with its number aria-hidden, and its gradient id comes from useId. Step dots (tour and get-started) are role=img. Also fixed two more: the trends hourly chart (role=img, label includes the peak hour) and coach Suggested questions (role=group). rg shows no aria-label left on a role-less span/div. Headless /level: 0 duplicate ids, 8 of 8 gradient fills resolve, and the badge AX reads 'image: Level 2'. qa39 has no unread, so the Social sr-only text was code-verified only.
- 2026-12-29 07:34 bug_hunter: VERIFIED e8afaf7 by code read. rg finds no aria-label on a role-less span or div in app or components, and level.tsx:14 now uses per-instance useId gradient ids.
- 2026-12-29 05:49 verifier: DONE. `rg -n 'aria-label' components app | rg '<(span|div)' | rg -v 'role='` returns nothing. level.tsx uses useId gradient ids, as bug_hunter noted.
