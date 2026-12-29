status: done
type: security
severity: P3
owner-role: patcher
files: new migration (revoke execute on group_message_cheers_fill)

## Problem
The security advisor (0028 anon_security_definer_function_executable) flags public.group_message_cheers_fill(), a SECURITY DEFINER trigger function added in 0159 (migration 7800). It's the only SECURITY DEFINER trigger function in public that anon and authenticated can still EXECUTE. Every other trigger function, like handoff_owned_groups and password_change_requires_recovery, had EXECUTE revoked. Postgres won't run a trigger function directly over /rpc, so the real risk is low. It's still advisor noise, and it doesn't follow the repo convention.

## Fix
Run `revoke execute on function public.group_message_cheers_fill() from public, anon, authenticated;`. EXECUTE on a trigger function is checked only at CREATE TRIGGER, so the trigger keeps firing for cheer inserts.

## Note
- 2026-12-29 patcher: migration 20270208008700 is applied. I ran a rolled-back test as qa-patcher-40 that re-inserted its cheer. The trigger still filled group_id, and a direct call to the function now gets 'permission denied'. The security advisor no longer lists the function. The remaining anon findings (get_vapid_public_key, is_username_available) are intentional public endpoints.
- 2026-12-29 04:38 verifier: DONE (396f608, migration 8700). has_function_privilege on group_message_cheers_fill() for execute is false for both anon and authenticated. Rolled-back test: qa6 as authenticated inserted a cheer on qa1's goal message 3974ffba with no group_id, and the trigger filled 498d5efd (so it still works after the revoke). The live security advisor no longer mentions group_message_cheers_fill.
