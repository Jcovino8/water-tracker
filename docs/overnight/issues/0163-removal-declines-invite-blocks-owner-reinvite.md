status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/migrations/20270208001200_group_bans.sql, supabase/migrations/20270208007600_group_join_miss_limit.sql, supabase/migrations/20270208007700_group_invite_sticky_decline.sql

## Problem
Removing a member writes a fake "declined" onto any pending invite they still hold. Since 0152, any decline in the last 30 days makes invite_to_group skip silently. So when the owner re-invites the person they removed (the documented way to lift a removal), the call returns `{"ok":true,"invited":1}`, but no invite row is created and no push is sent. The ban stays for 30 days, and nobody is told.

The precondition is easy to reach. join_social_group (code join) never clears the joiner's pending invites to that group. So "friend invites you, you join with the code instead" leaves a pending invite sitting in the inbox for a group you're already in. That's a second, smaller bug: a stale invite card.

## Repro
Rolled-back test on prod (qa accounts, nothing kept), 2026-12-29 08:50 UTC:
1. As postgres, insert a pending group_invites row for qa2 in group 129737db (qa2 is already a member, which is the same state a code join leaves behind).
2. As qa1 (owner): `remove_group_member(g, qa2)` returns `{"ok": true}`.
3. As qa1: `invite_to_group(g, array[qa2])` returns `{"ok": true, "invited": 1}`.
4. Result: pending invites = 0, bans = 1. qa2 can't rejoin by invite or by code for 30 days.

## Root cause
- 20270208001200_group_bans.sql:24 remove_group_member: `update group_invites set status = 'declined', responded_at = now() where ... status = 'pending'`
- 20270208007700_group_invite_sticky_decline.sql invite_to_group: any `status = 'declined'` within 30 days counts as the invitee's own decline, with no exception for the owner.
- 20270208007600_group_join_miss_limit.sql join_social_group: the member insert leaves pending invites in place.

## Proposed fix
1. In remove_group_member, delete the pending invites (or set a distinct status such as 'revoked') instead of setting 'declined'. Relax the group_invites status check if needed.
2. In invite_to_group, skip the 30-day sticky check when `uid = v_owner` and the invitee is banned, because the owner is deliberately lifting a removal. Alternatively, count only declines the invitee made through respond_group_invite.
3. In join_social_group (and in respond_group_invite's accept path), mark the joiner's other pending invites to that group 'accepted' (or delete them).
4. Optional one-time cleanup: re-status existing 'declined' rows created by removals. They can't be told apart now, so a cleanup isn't required.

## Acceptance criteria
- Code-join while holding a pending invite leaves 0 pending invites for that user and group.
- Owner removes X, then re-invites X: exactly 1 pending invite row is created, the push fires, and accepting it deletes the ban and adds membership.
- A real decline by X still makes later invites silent for 30 days (0152 behavior unchanged).
- A non-owner member still can't re-invite a removed user.

## Notes log
- 2026-12-29 08:51 bug_hunter: filed. Rolled-back repro above. Current prod has 0 stale pending invites, so there's no live victim yet.
- 2026-12-29 patcher: migration 20270208008300 applied (bodies taken from live). remove_group_member and the refusal path in respond_group_invite now DELETE pending invites instead of writing 'declined'. invite_to_group skips the sticky check when the owner invites a banned user. join_social_group marks pending invites 'accepted'. Rolled-back test with O/X/Y:
  - A code join with a pending invite leaves pending 0 and accepted 1.
  - O removes X: ban 1, pending 0, declined 0.
  - Y re-invites X: invited 0.
  - O re-invites X: 1 pending row. X accepts, the ban is gone and X is a member.
  - X leaves, O invites, X declines, O invites again: {invited:1} but 0 pending, so the 0152 sticky decline still holds.
  Old removal-made declines can't be told apart from real ones, but the owner bypass covers re-inviting a banned user.
- 2026-12-29 09:09 bug_hunter: verified live (rolled back). Pending invite, then remove, then owner invite gives invited:1, pending=1, and accept gives bans=0, member=1. A code join with a pending invite gives pending=0 (status accepted).
- 2026-12-29 05:53 verifier: DONE. bug_hunter's rolled-back live test (remove, owner re-invite: invited 1, pending 1, accept gives bans 0 and member 1; code join gives pending 0) matches the AC. The core-flow group steps are green at 05:06.
