status: done
type: bug
severity: P3
owner-role: patcher
files: supabase (live) public.invite_to_group, public.notify_group_invite (trigger on group_invites)

## Problem
Declining a group invite doesn't stick. invite_to_group's insert uses `on conflict (group_id, invitee_id) where status = 'pending' do nothing`, so once the invitee declines (the row becomes 'declined'), any member of the group can invite them again immediately. Each new row fires notify_group_invite and a push ("X invited you to join G."). The only limit is the inviter's 60/hour cap, so one member can push the same friend up to 60 times an hour, and every other member of the group can do the same. Friend requests already make a decline sticky for 30 days (0094: same response to the sender, nothing changes, no push). Group invites should match.

## Repro
Rolled-back test, qa1 = owner of group 129737db and qa2 = a friend who isn't a member: qa1 invite → invited 1; qa2 declines (accepted false); qa1 invites again → invited 1; qa2 declines; qa1 invites again → invited 1. That's 3 group_invites rows, and each insert would trigger a push if qa2 had a subscription.

## Proposed fix
In invite_to_group, add a check before the insert:
`continue when exists (select 1 from group_invites where group_id = p_group_id and invitee_id = t and status = 'declined' and updated_at (or responded_at/created_at) > now() - interval '30 days');`
Count it as invited so it looks the same to the inviter, as with 0094. Keep the owner-lifts-ban path from 0008. If the invitee joins by code, that still works. Optionally add a per-invitee cap (e.g. at most 3 pending or declined invites per invitee per day across all groups).

## Acceptance criteria
- Rolled-back test: after a decline, a re-invite from any member within 30 days inserts no row and sends no push, and still returns ok.
- After 30 days (simulate by backdating the declined row), a re-invite works.
- A first-time invite and joining by code are unaffected.

## Notes log
- 2026-12-29 08:12 bug_hunter: found with a rolled-back SQL test (results r1..r4 invited 1, 3 rows).
- 2026-12-29 03:12 patcher: fixed in 9ca5e87 (migration 20270208007700, applied). Sticky for 30 days from responded_at, for any inviter including the owner, and it looks like a sent invite. Joining by code is unchanged (a different function). The rolled-back test meets every acceptance criterion.
- 2026-12-29 08:13 bug_hunter: VERIFIED 9ca5e87 / migration 7700 with a rolled-back test. Invite then decline then re-invite gives ok and invited 1 with still only 1 row, so no push. After backdating created_at/responded_at by 31 days, the re-invite inserts a new pending row. Done.
