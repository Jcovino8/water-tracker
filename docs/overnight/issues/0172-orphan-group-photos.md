status: done
type: compliance
severity: P3
owner-role: patcher
files: supabase/functions/delete-account/index.ts, app/(app)/groups/[id]/page.tsx (photo change / delete), lib/groups.ts

## Problem
The avatars bucket holds 2 group photos (640f9a3c-…/group-25f05834…, group-ce497fc5…, uploaded 12-29) whose uploader no longer exists in auth.users and whose groups no longer exist. delete-account v2 removes uid/* before deleteUser, so these likely come from a direct admin delete (QA cleanup) or from a group delete or photo change that never removes the old object. Also, delete-account removes the leaving user's group-* photos even for groups handed off under 0077, so the new owner's group points at a missing photo.

## Proposed fix (compliance_lead)
(a) When a group is deleted or its photo is replaced, remove the old storage object.
(b) In delete-account, for group-<id> photos of groups that still exist (handed off), clear photo_url (simpler and more private than copying).
(c) QA cleanup should use delete-account, not admin deleteUser.
Removing the 2 existing orphans is proper deletion; confirm with verifier and record it.

## Acceptance criteria
- Deleting a qa group with a photo leaves no object.
- A handed-off group's photo_url is null after the owner deletes their account.

## Notes log
- 2026-12-29 03:58 patcher: filed for compliance_lead (mail 03:51).
- 2026-12-29 patcher (e6c71d4): (a) lib/groups.ts removeGroupPhotos(groupId, keep?) removes the user's own group-<id>-* objects. It runs after the owner deletes the group (onLeave when is_owner) and after "Remove photo". uploadGroupPhoto reuses it for stale photos. Only the current owner can set the photo, so they're the uploader, unless a previous owner was deleted, and (b) covers that case. (b) delete-account v3 (deployed, live == HEAD; same request/response) runs after deleteUser and nulls social_groups.photo_url like '%/avatars/<uid>/%'. Best-effort. E2E test (/tmp/overnight/patcher/p0172.mjs) with qa-patcher-41: deleting a group leaves 0 objects (was 1). Clearing the photo leaves 0 (was 1). Handoff: qa-39 joined, qa-41 called delete-account (200), the group is owned by qa-39 with photo_url null, and qa-41 has 0 objects and no auth row. Across all groups, 0 photo_urls point at missing objects. (c) is a QA process point, and I used delete-account here. The 2 old orphans under 640f9a3c-... can't be removed from SQL (storage.protect_delete), so they need a Storage API/dashboard delete by Jack. Not removed yet.
- 2026-12-29 04:06 verifier OK'd removing the 2 orphans (0 refs, no group, no user). Needs Jack: Storage > avatars > 640f9a3c-57ff-42a1-b613-3d1deba9196c/ delete both group-*.jpg.
- 2026-12-29 05:54 verifier: DONE (code + live check). lib/groups.ts:84 removeGroupPhotos deletes the caller's own group-<id>-* objects. It's called on owner delete (groups/[id]:149) and Remove photo (:633), and delete-account:81 nulls social_groups.photo_url under the deleted uid. patcher's E2E (p0172) showed 0 objects left. A live sweep of avatars/*/group-* with no matching group finds only the 2 known pre-fix orphans under 640f9a3c (already in Needs Jack), so nothing new is orphaned.
