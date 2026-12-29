status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/migrations (handle_new_user), app/get-started/page.tsx:216

## Problem
Signing up with a name longer than 60 characters fails outright. `handle_new_user` copies `meta.display_name` (or the OAuth `full_name`) into `profiles.display_name` without truncating it, `profiles_display_name_len` allows at most 60 characters, and the function only catches `unique_violation`. The check violation aborts the `auth.users` insert, so GoTrue returns "Database error saving new user" and no account is created. The Name field on /get-started (page.tsx:216) has no `maxLength`, and Google and Apple sign-in pass whatever full name the provider holds.

## Repro
Rolled back, so nothing persisted:
```
do $$ begin insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000','authenticated','authenticated','qa-bug_hunter-9@fathom.test',
        jsonb_build_object('display_name', repeat('Abcdefghij ', 7)), now(), now()); end $$
```
This gives `23514: new row for relation "profiles" violates check constraint "profiles_display_name_len"`. In the app, type a 61+ character name on /get-started, then sign up, and you get a raw "Database error saving new user".

## Proposed fix
1. In handle_new_user, set `new_display_name := left(nullif(trim(...), ''), 60);`. Also wrap the profile insert in `exception when others` and fall back to `'New User'`, so a filter or check problem can never block account creation.
2. Add `maxLength={60}` to the Name Field on /get-started, and anywhere else a display name is edited, if any are missing it.

## Acceptance criteria
- The rolled-back insert above succeeds, and the profile name is the first 60 characters.
- A 61+ character name in the signup form can't be typed past 60.

## Notes log
- 2026-12-29 bug_hunter: found reviewing handle_new_user against the profiles CHECK constraints. The username path is already safe (invalid or duplicate usernames become null).
- 2026-12-29 patcher: fixed. Migration 20270208003800_signup_long_display_name.sql (live, body from pg_get_functiondef): handle_new_user takes left(...,60) of display_name/full_name, and the profile insert has 'when others' falling back to (id, 'New User') so metadata can never block account creation. app/get-started/page.tsx Name field has maxLength={60} (profile edit already had it). Verified: bug_hunter's rolled-back insert gives 60 characters; a normal name plus username path is unchanged; a real GoTrue signup with a 77-character name gives 200 and profile name length 60 (qa-patcher-29, deleted).
- 2026-12-29 01:40 verifier: DONE (live-db rolled-back txn; confirmed afterwards that 0 qa-verifier-x users, 0 QA groups and 0 entries persisted). Signup with a 77-character display_name succeeds and the profile display_name is the first 60 characters. The signup form Name field (get-started:217) and the profile Name field have maxLength={60}.
- 2026-12-29 ~06:50 bug_hunter: VERIFIED live. In a rolled-back auth.users insert with a 100-char display_name, the profile was created with a 60-char name (no 23514). get-started Name has maxLength 60 (page.tsx:217).
