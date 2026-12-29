status: done
type: security
severity: P3
owner-role: patcher
files: new migration (block_suspended_writes, trigger on group_message_cheers)

## Problem
block_suspended_writes (moderation, 0082 era) stops a suspended account from messaging, nudging, inviting, friend-requesting, editing its profile and joining challenges. Two social writes added later skip it:
- cheer_friend (0044, migration 6000) inserts coach_notifications kind 'cheer', which sends the friend a push with the sender's display name. The trigger only blocks kind 'nudge'.
- group_message_cheers (0159, migration 7800) has no block_suspended_writes trigger.
So a suspended user can still push their name to friends and leave visible cheers in group chats.

## Fix
An additive migration. In the coach_notifications branch, block kind in ('nudge', 'cheer') sent by auth.uid(). Add a BEFORE INSERT block_suspended_writes trigger on group_message_cheers. Deleting your own cheer stays allowed.

## Acceptance criteria
- Rolled-back test: a suspended user gets 42501 from cheer_friend (or cheer_friend reports an error) and from a group_message_cheers insert. A non-suspended user still succeeds at both.

## Notes log
- 2026-12-29 patcher: found in my own review of 6000/7800 against block_suspended_writes.
- 2026-12-29 patcher: migration 20270208008500 applied. Rolled-back test with suspended S, friend F and F's goal row in a shared group: before the fix, cheer_friend and the group cheer both returned ok. After it, both return 42501 'Your account is suspended...'. Without the suspension, both still return ok. Client: chat shows 'Couldn't send that cheer', and the friend cheer shows its usual error toast.
- 2026-12-29 04:30 verifier: DONE (926a29d, migration 8500). block_suspended_writes is on group_message_cheers (10 tables total). Rolled-back test, qa6 as the authenticated cheerer, qa1 as the friend at 120 oz today (accepted friendship inserted in the transaction): with qa6 suspended, cheer_friend(qa1) and the group_message_cheers insert on qa1's goal message 3974ffba both give 42501 "Your account is suspended...". Not suspended: cheer_friend gives ok:true and the cheer insert succeeds. Both rollbacks held (0 suspensions, friendships, cheers and test entries remain).
