status: review
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations/20270110000000_groups_chat_photos.sql (remove_group_member, join_social_group)

## Problem
`remove_group_member` only deletes the membership row. join_code isn't rotated and there's no ban list, so a removed (for example abusive) member can rejoin immediately with the same code via `join_social_group`. Removal is effectively meaningless for moderation.

## Repro
1. Owner A creates a group, and B joins with the code.
2. A calls rpc remove_group_member(B).
3. B calls rpc join_social_group({p_code}) with the same code, and is a member again. Verified live: after removal, qa-bug_hunter-2 rejoined group 129737db with the same code and got {ok:true}.

## Proposed fix
Add `social_group_bans(group_id, user_id, created_at)` (no client grants). remove_group_member inserts the ban, and join_social_group refuses with "You can't rejoin this group." Optionally offer the owner "Reset invite code". The owner can unban by re-adding (out of scope).

## Acceptance criteria
- A removed user gets a friendly error on rejoin.
- Other users can still join with the code.

## Notes log
- 2026-12-29 bug_hunter: filed.
- 2026-12-29 bug_hunter: also, join_social_group doesn't check user_blocks, so a user the owner has blocked can still join with the code (and then see members' totals and chat). The ban check should also cover 'owner blocked the joiner'. respond_group_invite should apply the same checks.

## Patcher notes
Fixed in migration 20270208001200_group_bans.sql (applied live). New table social_group_bans (RLS on, no client grants).
- remove_group_member now records a ban and declines that user's pending invites to the group.
- join_social_group refuses ("You can't join this group.") when the user is banned or blocked either way with the owner.
- respond_group_invite: when the owner invites someone, accepting lifts the ban. Invites from other members and blocks still refuse, and the invite gets marked declined.
- invite_to_group: non-owners skip banned users, and everyone skips users blocked with the owner.
Verified in a rolled-back transaction on group 16717f81: remove gives ok, rejoin by code is refused, another user joins ok, an owner re-invite gets accepted and the user is a member again, and a join after a block with the owner is refused.
