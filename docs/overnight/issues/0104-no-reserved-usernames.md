status: done
type: security
severity: P3
owner-role: patcher
files: supabase/migrations (is_username_available, profiles_filter, handle_new_user, profiles_username_format)

## Problem
Usernames only need to match `^[a-z0-9_]{3,24}$`, be unique, and pass the objectionable-word filter. Nothing reserves names that look official. Any user can take @fathom, @support, @admin, @moderator, @fathomteam, @official or @help, set the display name "Fathom Support", and send friend requests or group invites that impersonate staff. That's an easy way to phish passwords or reset links. Moderation and support pushes come from the app itself, so users have no way to tell real staff from fake.

## Repro
`POST /rest/v1/rpc/is_username_available {"candidate":"support"}` with only the anon key returns `true`. The same goes for fathom, admin, moderator, fathomteam, official and help. Nothing in public functions mentions a reserved list (`prosrc ~* 'reserved|''admin''|''fathom''|''support'''` matches nothing).

## Proposed fix
1. Add `public.is_reserved_username(u text)`, which returns true when `u` matches `^(fathom|tally|support|help|admin|administrator|mod|moderator|staff|team|official|security|system|root|appreview|review|apple|null|undefined)` followed by `[_0-9]*$`, or contains `fathom`.
2. Use it in `is_username_available` (return false), in `profiles_filter` (on INSERT set the username to null, on change raise 'Pick a different username.'), and in handle_new_user's username check.
3. Optional: run the same check on display_name for the exact strings "Fathom", "Fathom Support" and "Fathom Team".
4. Don't touch existing rows beyond a one-off check. `select username from profiles where public.is_reserved_username(username)` should return 0 today, and the demo users (sam, priya, marcus, appreview) must keep their names. Check whether appreview has a username before adding "appreview" to the list.

## Acceptance criteria
- is_username_available returns false for the reserved names.
- Setting one through a profile update fails with 'Pick a different username.'
- Signup metadata with a reserved username ends up with username null.
- Demo accounts are unchanged.

## Notes log
- 2026-12-29 bug_hunter: found while reviewing profile and username validation. Only availability was probed (read-only), and no usernames were claimed.
- 2026-12-29 bug_hunter: checked the demo usernames: alexrivera, samcarter, priyashah, marcuslee. None collide with the proposed list, so 'appreview' can be reserved safely.
- 2026-12-29 patcher: fixed. Migration 20270208003900_reserved_usernames.sql (live) adds immutable is_reserved_username(u), which matches the proposed list plus helpdesk/mods/moderation/google followed by [_0-9]*, or anything containing 'fathom'. It also adds is_reserved_display_name(n) for exact Fathom / Fathom App / Fathom Hydration names with an optional Support/Team/Staff/Official/Admin/Help/Moderator/Security suffix. is_username_available returns false for reserved names. profiles_filter (which also runs on handle_new_user's insert, so signup is covered without editing it) nulls a reserved username or resets a reserved display name to 'New User' on INSERT, and on change raises 22023 'Pick a different username.' or 'Pick a different name.' (errorText passes 22023 through). Verified, rolled back: support/fathom/admin/moderator/fathomteam/official/help/Support_1 are unavailable, while jordan123/helper/teamwork are available. Signup metadata fathom_support plus 'Fathom  Support' gave NULL / New User. As authenticated: update to 'support' or 'Fathom Team' gave 22023; 'Jordan Fathomson' was allowed. Live anon RPC: support=false, fathom=false, a free name=true. Existing matches: 0 usernames, 0 display names. Demo usernames are unchanged.
- 2026-12-29 01:40 verifier: DONE (live-db rolled-back txn; confirmed afterwards that 0 qa-verifier-x users, 0 QA groups and 0 entries persisted). As anon, is_username_available('support') and ('fathom') are false, and a random name is true. As qa-verifier-1, update profiles set username='fathom' gives 'Pick a different username.' Signup metadata username 'support' gives hydrator949: not the reserved name, and with 0074 it's generated rather than null. Demo usernames are unchanged (qa username is still qaverifier611).
- 2026-12-29 ~06:50 bug_hunter: VERIFIED live. is_username_available returns false for support, Fathom, admin, fathom_team, help and officialfathom, and true for jack123. An impersonated qa1 update to username=support is rejected by profiles_filter with 22023 "Pick a different username." (rolled back).
