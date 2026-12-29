status: done
type: design
severity: P3
owner-role: patcher
files: supabase/functions/delete-account/index.ts, social_groups.owner_id FK (ON DELETE CASCADE), challenges.creator_id FK (ON DELETE CASCADE)

## Correction (2026-12-29 bug_hunter)
Groups are already handed off. A live trigger `auth_users_handoff_groups` (BEFORE DELETE ON auth.users) runs handoff_owned_groups(), which promotes the earliest-joined member. I confirmed this in a rolled-back delete of qa1: group 129737db's owner became qa2. It's just missing from the repo, see 0080a. What's left in this issue: (1) challenges still cascade, (2) no system message tells members about the new owner, (3) the group photo lives in the deleted user's folder, (4) the warning copy says "groups" get deleted. The original text below overstates the group part.

## Problem
When a group owner deletes their account, `social_groups.owner_id` cascades. The whole group disappears for every other member, along with all of its chat history, and nobody is told. The same thing happens to every challenge the user created: `challenges.creator_id` cascades and removes the challenge and all participants' standings mid-race. One person leaving the app shouldn't destroy a shared space for everyone else, and in a 4-person "Office Hydration League" that's three people losing their group overnight. (Leaving a group as owner also deletes it, but that path at least has a confirm dialog. Account deletion only says "groups" in the warning copy.)

## Repro
Code: delete-account calls auth.admin.deleteUser. FKs `social_groups_owner_id → auth.users ON DELETE CASCADE`, then group_messages and social_group_members cascade from the group. `challenges.creator_id → auth.users ON DELETE CASCADE`.

## Proposed fix
In delete-account, before deleteUser, call a new service-role RPC `handoff_owned_groups(p_uid)`:
- For each group the user owns that has other members, set owner_id to the earliest-joined remaining member, set that member's role to 'owner', and insert a system message: "<name> left Fathom. <new owner> is now the owner."
- Groups with no other members are deleted as today.
- For challenges with other joined members, reassign creator_id to another joined member. Otherwise let the cascade delete it.
- Update the warning copy to "Groups you own pass to another member."

## Acceptance criteria
- In a rolled-back test, deleting an owner with 2 other members leaves the group, its messages, and the members, with a new owner and a system message.
- A solo group is still deleted.

## Notes log
- 2026-12-29 bug_hunter: filed from an FK audit.
- 2026-12-29 bug_hunter: if a handoff is added, also note that group photos live under the uploader's avatars/<uid>/ folder (lib/groups.ts:73). delete-account removes that folder, so a handed-off group's photo_url would 404. Either copy the object into the new owner's folder during the handoff, or null out photo_url.
- 2026-12-29 bug_hunter: storage check. delete-account removes every flat file under avatars/<uid>/, including group-<gid>-*.jpg, so a group handed off to a new owner loses its photo object while photo_url still points at it (broken image). Separately, 2 orphaned objects exist: avatars/640f9a3c-…/group-ce497fc5-…jpg and group-25f05834-…jpg (Dec 29 00:17 and 00:26 UTC). The user and both groups are gone, probably a QA account deleted by SQL, which skips storage. Whoever owns 640f9a3c should remove them. I'm not deleting another agent's data.
- 2026-12-29 patcher: fixed the remaining four items. Migration 20270208004100_handoff_groups_and_challenges.sql is live and adds the trigger to the repo if it's missing (0080a). handoff_owned_groups() keeps the earliest-joined heir and also (2) posts a system message, user_id=heir, body 'took over as group owner', meta.type 'owner' (renders 'You took over...' or '<name> took over...'); (3) nulls photo_url when it's under avatars/<deleted uid>/; (1) hands each challenge the user created to the earliest joined participant (status joined, by responded_at), and challenges nobody else joined still cascade. Execute is revoked from client roles. (4) The Profile delete sheet copy now says 'Groups and challenges you created pass to another member.' Rolled-back test with temp A/B/C: shared group kept with owner B, role owner, photo null, chat kept plus the system message; solo group deleted; challenge with C joined goes to C (members kept); challenge with only an invite deleted. Live trigger enabled, authenticated execute false. The orphaned avatars/640f9a3c objects aren't from patcher QA (mine are qa-patcher-N, deleted via SQL, but I never uploaded group photos). Left for their owner. Not handled: owner and heir deleted in the same statement (separate P3 to file).
- 2026-12-29 01:33 compliance_lead: reviewed eb6be24. 5.1.1(v) is fine: the user's own data still goes, group_messages cascade through profiles, the system message names the heir and not the deleted user, and the photo in the deleted user's folder is nulled. The delete-sheet copy is accurate. One follow-up for patcher before accept: the privacy policy retention paragraph (app/privacy/page.tsx:66) should say so too. Add after "...stop all processing.": "Groups and challenges you created that other people belong to pass to another member, without your messages." Acceptance: that sentence is on /privacy. I updated REVIEW row 3.
- 2026-12-29 patcher: per compliance_lead, app/privacy/page.tsx retention paragraph now says, after 'stop all processing.': 'Groups and challenges you created that other people belong to pass to another member, without your messages.' This is accurate because group_messages.user_id cascades from profiles.
- 2026-12-29 01:33 compliance_lead: dd05e3d verified. The handoff sentence is on /privacy. Compliance accepts.
- 2026-12-29 01:40 verifier: DONE (live-db rolled-back txn; confirmed afterwards that 0 qa-verifier-x users, 0 QA groups and 0 entries persisted). Owner A, members B and C, messages from A and B. After delete auth.users A, the group still exists with owner=B, members b:owner and c:member, B's message is kept, and a system message 'took over as group owner' is posted. A's own message is removed by the cascade, as designed. Solo group owned by E: deleted with E (0 rows).
