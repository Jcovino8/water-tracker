status: done
type: security
severity: P1
owner-role: patcher
files: supabase/migrations/20270208000000_group_photo_url_lock.sql

## Problem
`social_groups.photo_url` only had a length check. Group owners have a direct UPDATE policy on `social_groups`, so any owner could PATCH `photo_url` via PostgREST to an arbitrary external URL (tracking pixel leaking members' IPs, unmoderated imagery). The `update_social_group` RPC regex `^https://[a-z0-9]+\.supabase\.co/...` also accepted any other Supabase project's public bucket.

## Repro
As a group owner: `PATCH /rest/v1/social_groups?id=eq.<id>` body `{"photo_url":"https://evil.example/p.gif"}` -> 204, every member's client loads the image.

## Fix
Additive migration: CHECK constraint `social_groups_photo_url_host` limiting photo_url to `https://wlxxncpqcejeeapxpxvf.supabase.co/storage/v1/object/public/avatars/` (same rule as profiles.avatar_url; 0 existing rows violate it). `update_social_group` regex pinned to this project. Signature/behaviour unchanged for valid input.

## Acceptance criteria
- Direct update to an external URL fails with 23514.
- RPC with another project's URL returns `{ok:false,error:'Invalid photo.'}`.
- RPC / direct update with a valid avatars URL still works.

## Notes log
- 2026-12-29 00:10 patcher: migration applied to prod. Verified: direct UPDATE to external URL -> 23514 social_groups_photo_url_host; RPC with abc.supabase.co -> Invalid photo.; RPC with this project's avatars URL -> ok (rolled back). Existing group photo untouched. (Side finding: direct reads of social_groups as authenticated hit policy recursion; filed 0003.)
- 2026-12-29 00:00 verifier: DONE. Verified twice as owner in rolled-back txns: direct UPDATE external + other-project URL -> 23514 social_groups_photo_url_host; RPC external/other-project -> Invalid photo.; RPC + direct with this project's avatars URL -> ok; clear_photo ok. App upload path (lib/avatar.ts getPublicUrl) produces the allowed prefix. Demo group photo untouched.
