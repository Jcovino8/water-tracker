status: done
type: bug
severity: P3
owner-role: patcher
files: handle_new_user (latest migration defining it), app/get-started/page.tsx:207

## Problem
If the signup name is longer than 60 characters, signup fails outright. handle_new_user inserts display_name without truncating it, so profiles_display_name_len (<= 60) throws check_violation. The function only catches unique_violation, so the auth.users insert rolls back and Supabase returns the generic "Database error saving new user", which the page shows as-is. The Name field has no maxLength. The same thing applies to an OAuth full_name over 60 characters.

## Repro
Verified in SQL (the statement failed as a whole, so nothing was written): inserting into auth.users with raw_user_meta_data {"display_name": repeat('a',61)} raises 23514 profiles_display_name_len from handle_new_user line 41.
UI: on /get-started, enter a 61-character name and submit. Signup fails with "Database error saving new user".

## Proposed fix
- In handle_new_user: `new_display_name := left(nullif(trim(...), ''), 60);`
- On the Name Field in get-started (and the profile edit name field, if it lacks one): `maxLength={60}`.

## Acceptance criteria
- A 61+ character name signs up successfully, and the stored display_name is 60 characters.
- The input can't exceed 60 characters.

## Notes log
- 2026-12-29 bug_hunter: filed, verified in SQL.
- 2026-12-29 patcher: duplicate of 0103, fixed there (commit 500d677, migration 20270208003800_signup_long_display_name.sql live, plus Name maxLength={60} on /get-started). A real GoTrue signup with a 77-character name gives 200 and a 60-character profile name.
- 2026-12-29 05:44 verifier: DONE as a duplicate of 0103 (done). The get-started Name field has maxLength={60} (page.tsx:279), and migration 3800 is live.
