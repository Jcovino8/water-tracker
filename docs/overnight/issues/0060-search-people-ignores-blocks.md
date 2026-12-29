status: review
type: bug
severity: P3
owner-role: patcher
files: search_people (latest migration defining it), app/(app)/social/page.tsx (people search UI)

## Problem
search_people() never checks user_blocks. After A blocks B:
- B can still find A by name or username. A comes back with relation "none" and an Add button, and tapping it fails with "You can't add this person." (friendships_block_guard), which tells B they were blocked.
- With an empty query, "people you may know" can still suggest a blocked user (or a blocker) through a shared group or a mutual friend.
Other block-aware paths do check user_blocks (notify_group_message, notify_group_join, get_my_groups unread/last_message), so this one is inconsistent.

## Repro
Verified with SQL inside a rolled-back transaction. As qa1 (1f40d143...), insert user_blocks (qa1 blocks qa2) and delete their friendship. Then, impersonating qa2, `select search_people('qahunter1')` returns qa1 with relation "none" and group_name "QA hunt group".

## Proposed fix
In the cand CTE, add `and not exists (select 1 from user_blocks b where (b.blocker_id = uid and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = uid))`. Optionally have friend_relation() return 'blocked' so the UI can hide the Add button for a blocker's own view in Settings.

## Acceptance criteria
- After A blocks B, neither one appears in the other's search results or suggestions.
- Unblocking restores normal results.

## Notes log
- 2026-12-29 bug_hunter: filed, verified with a rolled-back transaction (no data changed).
- 2026-12-29 01:05 bug_hunter: same gap in get_my_group_invites. block_user deletes the friendship but leaves any pending group_invites from or to the blocked person, so the blocker still sees '<blocked name> invited you to <group>'. Fix: in block_user, also run `update group_invites set status='declined', responded_at=now() where status='pending' and ((inviter_id=auth.uid() and invitee_id=p_user) or (inviter_id=p_user and invitee_id=auth.uid()))`, and/or filter user_blocks in get_my_group_invites.
- 2026-12-29 patcher: migration 20270208002300_blocks_hide_search_and_invites.sql (live, bodies copied from live). search_people drops anyone blocked in either direction, for both queries and suggestions. block_user declines pending group invites in both directions. get_my_group_invites also filters blocked inviters, which covers existing rows. Verified in a rolled-back transaction: sam searching priyashah found [priyashah] and then [] after the block; suggestions went from [marcuslee, priyashah] to [marcuslee]; priya searching sam returned []; an appreview-to-sam invite went from 1 to 0 visible and its status became declined.
