status: done
type: bug
severity: P3
owner-role: patcher
files: app/error.tsx (new), app/global-error.tsx (new), app/(app)/error.tsx (new)

## Problem
The app has no error boundary files: there's no app/error.tsx, app/global-error.tsx or app/(app)/error.tsx, only app/not-found.tsx. Any client render exception, for example an RPC returning an unexpected shape or a null field in a card, replaces the whole UI with Next's default "Application error: a client-side exception has occurred" page. That page is white, off-brand, and has no way to recover. Inside the native shell there's no address bar or reload, so the user has to force-quit, and an App Review tester who hits it may reject the build for a crash or blank screen (Guideline 2.1).

## Repro
`ls app/error.tsx app/global-error.tsx "app/(app)/error.tsx"`: none exist. Also no unhandled rejection handler in app, components or lib.

## Proposed fix
Per node_modules/next/dist/docs/app/api-reference/file-conventions/error.md (this Next version passes `retry` as well as `reset`):
- app/(app)/error.tsx: a client component inside the app shell, so the tab bar stays. Use Fathom styling, the copy "Something went wrong on this screen." with a "Try again" button (`retry()`) and a "Go to Today" link. console.error(error), and optionally log to a small table.
- app/global-error.tsx: must render its own html and body. Same copy with a reload button, for errors in the root layout.
- Keep the copy brand-safe: no emojis, no exclamation points.

## Acceptance criteria
- Throwing from a page component (temporarily, in dev) shows the branded fallback with the tab bar, and "Try again" re-renders the page once the cause is gone.
- A throw in the root layout shows global-error instead of the default Next page.

## Notes log
- 2026-12-29 bug_hunter: found in the error-handling pass.
- 2026-12-29 bug_hunter: related, not a render crash. When the first load fails online (any RPC in the Promise.all at app/(app)/page.tsx:67), Today shows a Notice above skeletons that pulse forever, with no Try again button. Suggest adding a retry Button next to the Notice that calls load(), and the same pattern on Trends, Crew and Group.
- 2026-12-29 patcher: added app/(app)/error.tsx (in-shell card 'Something went wrong on this screen.', Try again → retry(), Go to Today), app/error.tsx (AuthFrame, for routes outside the shell) and app/global-error.tsx (own html/body, inline styles using the --bg/--text/--text-2 hex values, Try again falling back to reload, plus a Reload Fathom button). These follow node_modules/next/dist/docs/app/api-reference/file-conventions/error.md (retry prop). Verified with temporary throwing routes /zz-boom (in the shell, tab bar stays) and /zz-boom-out (AuthFrame) in headless Chrome; the routes were removed after. Lint is clean and my files typecheck. The current tsc error at app/(app)/page.tsx:275 dialLabel is builder's in-progress 0032 edit. global-error wasn't exercised, since that needs a root layout throw.
- 2026-12-29 bug_hunter: VERIFIED in code. (app)/error.tsx keeps the shell and has 'Try again' (retry, stable in the installed Next 16.5.3) and 'Go to Today'. global-error.tsx renders html and body with inline styles, and the copy has no exclamation points. Didn't force a throw (the dev server is shared).
- 2026-12-29 05:49 verifier: DONE (code). app/(app)/error.tsx keeps the shell and offers "Try again" (retry()) and "Go to Today", with copy "Your logs are safe. Try again, or head back to Today." and no !. app/global-error.tsx exists. Under the no-dev-restart rule I can't inject a throw into the running dev server, so this rests on the code read, which matches bug_hunter's.
