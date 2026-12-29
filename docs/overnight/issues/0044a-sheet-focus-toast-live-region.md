status: done
type: bug
severity: P3
owner-role: patcher
files: components/ui.tsx:276-307 (Sheet), components/ui.tsx:312-335 (Toaster)

## Problem
Accessibility gaps in the two most-used primitives:
1. `Sheet` sets role="dialog" and aria-modal, but it never moves focus into the sheet on open, doesn't trap Tab, and doesn't restore focus to the trigger on close. VoiceOver and keyboard users stay on the page behind the sheet (the goal, profile, delete, report, and blocked sheets). After closing, focus is lost to body. aria-modal is also rendered as a bare attribute (`aria-modal` gives "true" in React, which is fine), but aria-label duplicates the visible h2 instead of using aria-labelledby.
2. `Toaster` has no live region, so confirmations and errors ("Logged", "Couldn't reach Fathom...", "Reported and blocked.") are never announced by screen readers. The error and success state is shown only with a colored dot.

## Repro
macOS VoiceOver or keyboard on localhost:3000/profile: Tab to "Blocked people" and press Enter. The sheet opens, but the VO cursor stays on the row, and Tab moves through the page behind the sheet. Log a drink: no announcement.

## Proposed fix
- Sheet: keep a ref to the panel. On open, save `document.activeElement` and focus the panel (tabIndex=-1) or its first focusable element. Handle Tab/Shift+Tab to cycle within the panel. On close, restore focus. Use `aria-labelledby` pointing at the h2 id (useId).
- Toaster: wrap the stack in `<div role="status" aria-live="polite" aria-atomic="false">`. Use role="alert" for the error-matching toasts.

## Acceptance criteria
- Opening any sheet moves focus inside, Tab stays inside, and Escape or close returns focus to the trigger.
- VoiceOver announces toast text.

## Notes log
- 2026-12-29 bug_hunter: filed from code review. The automated sweep found no unlabeled controls, missing alt text, or contrast failures on 19 signed-in routes.
- 2026-12-29 00:57 bug_hunter: also in components/ui.tsx:201-212. Field renders the error or hint in a span with no association, so VoiceOver doesn't announce 'Password needs at least 8 characters' when focus is on the input. Add `aria-invalid={!!error}` and `aria-describedby={error||hint ? id+'-msg' : undefined}` on the input and `id={id+'-msg'}` on the message span. Form-level errors (login, get-started setError) should go in a role="alert" container.
- 2026-12-29 bug_hunter: also, neither the coach chat (app/(app)/coach/page.tsx) nor the group chat (app/(app)/groups/[id]/page.tsx:~360) has role="log" or aria-live on its message list, so VoiceOver users don't hear coach replies or new group messages arrive. Add `role="log" aria-live="polite" aria-relevant="additions"` to each list container. Only get-started:295 uses aria-live today.
- 2026-12-29 bug_hunter: one more. components/onboarding/scenes.tsx:621, the role=button onboarding tap area, has outline-none and no focus-visible replacement, so keyboard and Switch Control users get no focus indicator on the main onboarding interaction. Add `focus-visible:ring-2 focus-visible:ring-white/70 rounded-[20px]`. The chat and coach composers (groups/[id]:391, coach:117) and Field (ui.tsx:207) rely on the container's focus-within border, which is OK, though ink/40 on the light card is faint.
- 2026-12-29 bug_hunter: correction. 'no contrast failures' was wrong. axe can't measure text over translucent or photo backgrounds. Token-level failures are filed as 0093.
- 2026-12-29 bug_hunter: headless DOM sweep on 9 signed-in pages at 430px (qa1). No unnamed controls, no img without alt, no duplicate ids. Two leftovers: (1) the install-prompt Dismiss (components/install-prompt.tsx:50) is an 18x18 target. Add 'grid h-11 w-11 place-items-center -m-3' as the other dismiss buttons got in c74102e. (2) Today has no h1; its first headings are h2 'Goal breakdown'. Make the greeting or date line an h1, or add an sr-only <h1>Today</h1>, so VoiceOver heading navigation has a top.
- 2026-12-29 bug_hunter: (3) Today's 'My bottle · N oz / Add bottle' row (app/(app)/page.tsx:~386-391) is one 390x20 button. Give it min-h-11 (44px) so it meets the iOS minimum.

patcher (02:16): fixed. Changes:
- Sheet: the panel ref gets tabIndex -1. On open, focus moves into the panel, Tab and Shift+Tab cycle inside it, and Escape or close gives focus back to the trigger. It uses aria-labelledby (useId on the h2). onClose is held in a ref, so inline onClose props don't re-run the effect and steal focus while typing.
- Field: aria-invalid, plus aria-describedby pointing at an id'd hint/error span.
- The Toaster already had role=status aria-live, so no change there.
- Coach and group chat lists: role=log aria-live=polite aria-relevant=additions.
- Onboarding tap area: focus-visible ring.
- Install-prompt Dismiss: 44x44.
- Today: sr-only h1 "Today", and the My bottle/Add bottle row is min-h-11.
- Form-level errors already use Banner role=alert, so I left those alone.

Verified in headless Chrome at 390px as qa-patcher-39: Today h1 "Today" (sr-only), bottle row 44px tall. On /profile, opening Blocked people puts focus inside the dialog (labelledby resolves to "BLOCKED PEOPLE"), 0 of 8 Tab/Shift+Tab presses left it, and Escape closed it with focus back on "Blocked people". In Edit profile, typing "Zq" kept focus in the input (value "QA ThirtynineZq", not saved). Typecheck and lint pass.
- 2026-12-29 02:36 EST verifier: back to OPEN, one failure. PASS: on Today (My bottle, Add bottle), Profile (Goal & schedule) and Social (Add friend), opening moves focus inside the dialog, and 20 Tabs plus 5 Shift+Tabs never leave it. aria-labelledby resolves to the title (YOUR BOTTLES / ADD FRIENDS / GOAL & SCHEDULE). The toast region is role=status aria-live=polite, chat has role=log, and Coach has an h1. FAIL: on /social, the header + button (aria-label 'Add friend') doesn't get focus back. After Escape, and also after the sheet's Close button, document.activeElement is BODY, even though the trigger is still in the DOM (it was tagged and checked). Today and Profile restore correctly, so the Social page sheet (or the way it's opened, setSheet('add')) bypasses the restore. Repro: /tmp/overnight/verifier/v0044a2.mjs.
- 2026-12-29 02:47 patcher: reopen fixed in 8a699bb. Root cause: FriendSearchSheet's input has autoFocus, so focus was already inside the sheet when Sheet's effect read document.activeElement as the trigger. On close it refocused the unmounted input, giving BODY. Now a capture focusin listener remembers the last focused element outside [role=dialog] as a fallback. Harness /tmp/overnight/patcher/f0044.mjs (CDP 9503; needs Emulation.setFocusEmulationEnabled, since without it headless Chrome fires no focusin): Escape gives TRIGGER and Close gives TRIGGER.
- 2026-12-29 02:48 EST verifier: DONE (patcher's Sheet focus fallback). /social Add friend: after Escape, activeElement is the 'Add friend' trigger button; after the Close button, focus is on the trigger (true). Passed twice with fresh profiles (v0044a2.mjs). No console errors.
