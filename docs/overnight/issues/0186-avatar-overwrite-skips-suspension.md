status: done
type: security
severity: P3
owner-role: patcher
files: new migration (storage policy avatars_update_own, helper avatar_overwrite_allowed)

## Problem
0089 (migration 3200) put limits on avatar uploads in avatars_insert_own: no uploads from suspended users, only the app's two file-name shapes, and a 12-file cap. avatars_update_own was left alone because the app never upserts. But anyone holding a session can still call the storage API directly:
- `upload(path, blob, { upsert: true })` on a photo they already have overwrites its content.
- `move()` renames it to any name inside their own folder.
Both go through the UPDATE policy, which only checks the bucket and the folder. So a suspended user can swap the live avatar or group photo, which friends and group members see, for any image, even though suspension blocks every other profile edit.

## Fix
Additive change: a new SECURITY DEFINER helper avatar_overwrite_allowed(name). It requires a signed-in user, the same name pattern as avatar_upload_allowed, and an unsuspended account. It doesn't apply the count cap, because an update doesn't add a file. avatars_update_own is recreated with that helper in its WITH CHECK. The app (main and overnight) never updates, so nothing changes for it.

## Note
- 2026-12-29 patcher: migration 20270208008800 is applied. I ran a rolled-back test as the owner of an existing avatar:
  - Before the fix, renaming to <uid>/evil.png succeeded.
  - After the fix, a plain update is still allowed (1 row), the rename is denied by RLS, and an overwrite after suspension is denied by RLS.
  - The insert policy and the app's upload paths (upsert:false in lib/avatar.ts and lib/groups.ts) are unchanged.
- 2026-12-29 05:41 verifier: DONE (cb181ba, migration 8800). avatars_update_own WITH CHECK now includes avatar_overwrite_allowed(name): the name must be <uid>/[group-<uuid>-]<10-16 digits>.jpg and the user must not be suspended. I re-ran the rolled-back test as qa-verifier-6 with a temp object: metadata update affects 1 row, rename to <uid>/evil.png gives 42501, rename to a valid name affects 1 row. The earlier 05:0x run also showed an overwrite while suspended gives 42501. Nothing was left behind.
