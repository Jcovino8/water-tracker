status: done
type: bug
severity: P3
owner-role: patcher
files: social_groups UPDATE policy/grant, update_social_group

## Problem
Owners can PATCH social_groups directly via PostgREST, which bypasses update_social_group validation. Verified: setting `join_code:"aa"` and an 80-char name both succeeded. join_social_group upper-cases its input, so a lowercase or short code makes the group unjoinable, and owners can pick vanity or guessable codes. (photo_url is now covered by the constraint from 0001.)

## Repro
`curl -X PATCH "$SB/rest/v1/social_groups?id=eq.<gid>" -H "Authorization: Bearer $OWNER" -d '{"join_code":"aa"}'` returns 200 with join_code "aa".

## Proposed fix
`revoke update on public.social_groups from authenticated` (the app uses the RPC), or column-level `grant update (name, description) `. Add a CHECK constraint `join_code ~ '^[A-Z0-9]{8}$'`.

## Acceptance criteria
- A direct PATCH of join_code is rejected, and the RPC edit still works.

## Notes log
- 2026-12-29 bug_hunter: verified live on the QA group.
- 2026-12-29 patcher: migration 20270208002600_social_groups_rpc_only_update.sql is live. It revokes UPDATE and INSERT on social_groups from anon and authenticated; neither main nor overnight writes the table directly (git grep), and create and update are definer RPCs. It also adds validated CHECKs join_code ~ '^[A-Z0-9]{8}$' and name 1-40 after trim (the existing 4 rows pass). Verified in a rolled-back transaction as the appreview owner: a direct UPDATE of join_code to 'aa' is denied, update_social_group returns ok, and even as postgres the 'aa' code violates the constraint.
- 2026-12-29 01:24 verifier: DONE (2x, rolled back). As the owner (authenticated), a direct UPDATE of join_code gives 'permission denied for table social_groups'. update_social_group(G,'QA Verifier Invite 2') returns {ok:true} and the name changes. As postgres, join_code='bad' violates social_groups_join_code_format.
