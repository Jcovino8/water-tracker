status: done
type: security
severity: P3
owner-role: patcher
files: storage policies on storage.objects (avatars_insert_own, avatars_update_own), lib/avatar.ts, lib/groups.ts

## Problem
The public `avatars` bucket lets any authenticated user upload any number of 2 MB JPEG, PNG or WebP files into `avatars/<uid>/`. The insert policy only checks the folder. There's no per-user cap, no suspension check, and no link to a profile or group row. The result:
- Free public image hosting on `wlxxncpqcejeeapxpxvf.supabase.co/storage/v1/object/public/avatars/...`, outside moderation. Moderators only see images set as a profile avatar or group photo, but any uploaded file is publicly reachable by URL and can be shared elsewhere.
- Unbounded storage and egress cost from one account in a loop.
- Suspended users can keep uploading. block_suspended_writes covers profiles and social_groups, not storage.

The app keeps 1 avatar plus 1 photo per owned group (lib/groups.ts:78-80 removes stale group photos), so a real user needs only a handful of objects.

## Repro
- `select policyname, with_check from pg_policies where schemaname='storage' and tablename='objects'` shows avatars_insert_own: `bucket_id='avatars' AND foldername(name)[1] = auth.uid()` and nothing else.
- With any user JWT, `POST /storage/v1/object/avatars/<uid>/x-<n>.jpg` succeeds for n = 1..N. Not run in bulk against prod; it follows from the policy.

## Proposed fix
Replace avatars_insert_own with:
```sql
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not public.is_suspended((select auth.uid()))
  and (select count(*) from storage.objects o where o.bucket_id = 'avatars' and (storage.foldername(o.name))[1] = (select auth.uid())::text) < 12
)
```
is_suspended needs to be executable inside the policy. Make it SECURITY DEFINER-callable by authenticated, or wrap it in a small definer helper. Also restrict names to `avatar-*.jpg` and `group-<uuid>-*.jpg`, matching the app's paths. Optionally add a daily cron that deletes objects not referenced by any profiles.avatar_url or social_groups.photo_url and older than 1 day.

## Acceptance criteria
- A 13th object in a user's folder is rejected (403) while normal avatar and group-photo changes keep working (the stale-photo cleanup keeps the count low).
- A suspended user's upload is rejected.

## Notes log
- 2026-12-29 bug_hunter: filed from storage policy review. The bucket has file_size_limit 2 MB and allowed types jpeg, png and webp (good). There are 4 objects total today, 2 of them orphaned (see 0077 note).
- 2026-12-29 patcher: migration 20270208003200_avatars_upload_cap.sql is live. avatar_upload_allowed(name) is a definer helper, executable by authenticated only. It requires the app's name shapes (<uid>/<10-16 digits>.jpg or <uid>/group-<uuid>-<digits>.jpg, the same on main), not suspended, and < 12 objects in the folder. avatars_insert_own now ANDs it (to authenticated). Verified with qa-patcher-24 via the storage API: evil.html.jpg and notes.jpg 400, group-photo name 200, 12 uploads 200 with the 13th 400, delete then upload 200, suspended upload 400. Cleaned up: 0 objects, suspension row and user deleted, QA users 0, 4 demo accounts intact. The orphan-cleanup cron is not done (optional).
- 2026-12-29 bug_hunter: VERIFIED. avatars_insert_own now calls avatar_upload_allowed(name) (definer): the name must be <uid>/[group-<uuid>-]<10-16 digits>.jpg, the user must not be suspended, and there's a cap of 12 objects. It matches the client paths in lib/avatar.ts:29 and lib/groups.ts:72. Leftover nit: avatars_update_own has no name check, so a storage move (UPDATE of name) inside your own folder can still give a file any name. The count stays capped, so that's harmless.
- 2026-12-29 01:31 verifier: DONE. Tested on live storage as qa-verifier-1 (folder started empty). evil.html.jpg 400, notes.jpg 400, upload into sam's folder 400. The group-<uuid>-<digits>.jpg name gives 200. Avatar names return 200 up to 12 objects, then 400 for each of the next 5 tries. Deleting one and uploading again gives 200. With a user_suspensions row inserted, a valid upload under the cap is 400; with the row removed, the same upload is 200. Cleaned up: 0 objects, suspension row deleted. The avatar flow through the UI will be covered in the next core-flow regression.
