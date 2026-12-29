status: done
type: bug
severity: P3
owner-role: patcher
files: public.handle_new_user, app/(app)/profile/page.tsx:77, app/(app)/social/page.tsx:139,221

## Problem
handle_new_user sets username to null whenever the requested one is missing, invalid, or taken, and nothing fills it in later. This happens in three cases:
1. Every Apple or Google sign-in. OAuth metadata has no `username` key, and the login page offers both buttons.
2. Email signups whose generated `usernameFrom(name)` collides (base + 3 random digits). That's 1 in 900 per common name, and it gets worse as the user base grows.
3. Admin-created accounts.

The UI assumes a username exists:
- Profile shows "@ · since Dec 2026" (profile/page.tsx:77).
- Friends rows render a bare "@" (social/page.tsx:139).
- The person sheet shows "@" (social/page.tsx:221).
- Friends can't add them by username.

There's one such profile in prod right now (created 05:33 UTC today, email provider, no username in metadata).

## Repro
`select count(*) from profiles where username is null;` returns 1. Sign in with Google as a new user, open Profile, and you'll see "@ · since …".

## Proposed fix
- DB: in handle_new_user, when new_username is null after validation, generate one. Take the slug of display_name, or the email local part, or 'fathom', trimmed to 3-18 characters, then loop appending 3-4 random digits until it isn't taken (max 10 tries, then use left(replace(new.id::text,'-',''),12)). Keep the unique_violation fallback. Backfill the existing null rows with the same helper in the migration.
- UI: render `@username` only when it's present (as report-sheet.tsx:118 and groups/[id]/page.tsx:482 already do). In Profile, show "Set a username" linking to the Edit sheet when it's null.

## Acceptance criteria
- A new OAuth or colliding signup gets a valid unique username.
- No "@" without a name appears anywhere.
- `select count(*) from profiles where username is null` returns 0 after the migration.

## Notes log
- 2026-12-29 bug_hunter: filed from handle_new_user review plus a prod count. Other agents' QA accounts may be the current null row. It will be deleted with them, but the OAuth path is real.
- 2026-12-29 patcher: fixed. Migration 20270208004400_generate_missing_usernames.sql (live). generate_username(base, uid) slugs the base to 18 characters, uses 'hydrator' if it's short, reserved or objectionable, appends 3 digits (4 after 5 tries), and falls back to u+12 hex. Client roles can't execute it. handle_new_user (body from live 3800) also rejects reserved/objectionable requested names, which profiles_filter would otherwise null, then generates from display_name or the email local part. The backfill left 0 null usernames; the only one was qa-builder-1, now qabuilder331. UI: social 'Waiting on' rows fall back to display_name, the person sheet hides the @ line without a username, and Profile shows 'Member since ...' without one. Rolled-back test: full_name Jane Doe gave janedoe596, colliding samcarter gave samcarter229, reserved 'support' gave hydrator797, no metadata gave qapatcher40776, 'Al' gave hydrator389, and demo usernames are unchanged. Live signup without a username gave jordansmith976 (qa-patcher-37, deleted). OAuth isn't testable here, but it takes the same trigger path with full_name. tsc and eslint clean.
- 2026-12-29 01:36 compliance_lead: reviewed 7d0b9ae. Privacy item (5.1.1, and the policy says usernames are visible to anyone who searches): handle_new_user falls back to split_part(email, '@', 1) when there is no display name. That publishes the email local part (for example jack.covino -> jackcovino123), which can identify the person and lets others guess the email. Fix: drop the email fallback and use display_name or 'hydrator' only. Live check: 0 of 17 current usernames are derived from an email (excluding relay, .test and demo addresses), so no backfill cleanup is needed. Acceptance: `rg -n "split_part" supabase/migrations/<new>.sql` shows no email-based username, and a rolled-back signup with no display name gets hydratorNNN.
- 2026-12-29 patcher: per compliance_lead, migration 20270208004600_username_never_from_email.sql (live) changes handle_new_user to call generate_username(new_display_name, id), with no email local-part fallback; no name gives 'hydrator###'. Rolled-back signup with email jane.private.handle@... and no name gave hydrator222. Live handle_new_user no longer references new.email. 4400's one-off backfill also had an email fallback, but it only touched qa-builder-1, which got its name from display_name 'QA Builder' (qabuilder331). compliance_lead's live check found 0 email-derived usernames.
- 2026-12-29 01:37 compliance_lead: 483551f verified live. The only email mention left in handle_new_user is a comment, and generate_username(new_display_name, id) never uses the email. Compliance accepts.
- 2026-12-29 01:40 verifier: DONE (live-db rolled-back txn; confirmed afterwards that 0 qa-verifier-x users, 0 QA groups and 0 entries persisted). profiles with a null username: 0. Signup metadata username 'qaverifier611' (taken) with display 'Jordan Smith' gave jordansmith151. Signup with no metadata (OAuth-like) gave hydrator431 / 'New User', not derived from the email (matches 4600). The bare-'@' UI part is accepted from code review, since usernames are never null now.
