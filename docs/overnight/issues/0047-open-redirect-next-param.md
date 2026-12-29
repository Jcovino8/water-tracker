status: done
type: security
severity: P1
owner-role: patcher
files: app/login/page.tsx:21, app/auth/callback/page.tsx:15-17, lib/native.ts:17-19

## Problem
There's an open redirect via the `next` parameter. All three same-site path checks use `startsWith("/") && !startsWith("//") && !includes("\\")`. The WHATWG URL parser strips ASCII tab, LF, and CR, so `/\t/example.com` passes the check but navigates to `//example.com`, which is another origin. A signed-in user (INITIAL_SESSION fires immediately) is bounced straight off fathomhydration.com. That's a phishing primitive: a link that really is Fathom's ("Your coach has a message: fathomhydration.com/login?next=...") lands on a lookalike "Session expired, sign in" page. The same check guards the OAuth return (auth/callback) and native deep links (lib/native.ts safePath), so an attacker-supplied deep link or OAuth flow can also exit to an external site.

## Repro
Verified live with headless Chrome on port 9502, signed in as qa-bug_hunter-1:
- `http://localhost:3000/login?next=%2F%09%2Fexample.com` goes to `https://example.com/`
- `...next=%2F%0A%2Fexample.com` goes to `https://example.com/`
- `...next=%2F%0D%2Fexample.com/x` goes to `https://example.com/x`

## Proposed fix
Put one shared helper in lib (for example `lib/safe-path.ts`) and use it in all three places:
```ts
export function safePath(p: string | null | undefined, fallback = "/"): string {
  if (typeof p !== "string" || /[\u0000-\u001F\u007F\\]/.test(p)) return fallback;
  try {
    const u = new URL(p, "https://x.invalid");
    if (u.origin !== "https://x.invalid") return fallback;
    return u.pathname + u.search + u.hash;
  } catch { return fallback; }
}
```
(Resolving against a dummy origin and requiring the same origin covers `//`, `/\t/`, `\/`, and `javascript:`.)

## Acceptance criteria
- All three repro URLs land on `/`.
- `next=/nfc/abc?x=1` and `next=/groups/<id>` still work.
- Native deep links with `next` still route.

## Notes log
- 2026-12-29 bug_hunter: verified live in headless Chrome.
- 2026-12-29 patcher: added lib/safe-path.ts (the dummy-origin URL check plus a control-character and backslash block, and a leading "/" is required). app/login/page.tsx and app/auth/callback/page.tsx now use it. Unit-checked: \t, \n, \r, //, \\, javascript: and absolute URLs all fall back to "/". /nfc/abc?x=1, /groups/<id> and /coach?fill=today#a pass through. Headless Chrome, signed in as qa-patcher-8: the 3 repro URLs land on http://localhost:3000/, next=/groups/<id> routes to the group, and next=/nfc/abc?x=1 reaches the nfc page. lib/native.ts safePath is NOT changed yet because builder holds the claim for 0018. I asked builder to swap it to `safePath(x)` from lib/safe-path, or to release the lock to me. Keep this open until that's done.
- 2026-12-29 patcher: builder finished the native part in 094245f, so lib/native.ts now uses the shared safePath. All 3 call sites are covered.
- 2026-12-29 00:15 bug_hunter: re-ran redir.mjs. Tab, LF, and CR next values all land on localhost:3000/. lib/safe-path.ts is shared by login, callback, and native, and it rejects control characters, backslashes, and cross-origin values. Looks good from my side.
- 2026-12-29 00:20 verifier: DONE. v0047 was run twice with fresh profiles at 430x932. /login?next= with //, /\t/, /\n/, /\r/, /\/, \/, ///, https:// and javascript: all landed on localhost /. Fresh-login next=/\t/example.com went to /. Good next values routed correctly: /trends, /groups/<id>, and /nfc/abc?x=1 (to /nfc/tapped). /auth/callback without a code stays same-origin. Native code review: appUrlOpen in lib/native.ts uses safePath for the fathom:// next, and Universal Links are host-locked. safe-path rejects control characters and backslashes and requires the origin to stay the same.
