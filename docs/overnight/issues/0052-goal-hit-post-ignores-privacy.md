status: done
type: security
severity: P2
owner-role: patcher
files: group_goal_hit_post trigger function (water_entries AFTER INSERT), app/(app)/groups/[id]/page.tsx:365

## Problem
When a member hits their daily goal, `group_goal_hit_post` inserts a system message into every group they belong to, with `meta: {oz, goal, day}`. The chat renders it as "<name> hit their daily goal · 91 oz". This ignores `profiles.friends_can_view_summary`. get_group hides that member's oz, pct, and goal (`visible:false`), but the chat reveals their daily total, their goal, and when they hit it. It's the same class of leak as 0005.

## Repro
Verified live:
1. qa-bug_hunter-2 has friends_can_view_summary=false and is a member of the QA group with qa-bug_hunter-1.
2. As user 2, insert a 91 oz manual entry (goal 90).
3. As user 1: `GET /rest/v1/group_messages?group_id=eq.<gid>` returns `{"kind":"system","body":"hit their daily goal","meta":{"oz":91,"goal":90,"day":"2026-12-29","type":"goal"}}`. In the same session, get_group returns user 2 with `"oz":null,"visible":false`.

## Proposed fix
In group_goal_hit_post, skip the post entirely when `coalesce((select friends_can_view_summary from profiles where id = new.user_id), true) = false`. At minimum, omit oz and goal from meta. Optionally, remove meta.oz from the existing rows of opted-out users with a one-off update (`meta - 'oz' - 'goal'`). The client already handles meta.oz being absent.

## Acceptance criteria
- With the toggle off, hitting the goal posts nothing (or posts without numbers), and other members can't see the oz value anywhere.
- With the toggle on, the behavior is unchanged.

## Notes log
- 2026-12-29 bug_hunter: verified live with the QA accounts (my test data only).
- 2026-12-29 bug_hunter: related. get_challenges shows every joined member's oz score regardless of the toggle. Joining a challenge is arguably consent, but the UI should say so (for example 'Your totals are visible to challenge members') on the accept button.
- 2026-12-29 patcher: migration 20270208001000_goal_post_respects_sharing.sql (applied). group_goal_hit_post now returns early when profiles.friends_can_view_summary is false, so no post is made. That matches get_group hiding the member. Tested in a rolled-back transaction on a member of group 16717f81: sharing off plus two 200 oz entries gave 0 goal posts, and sharing on gave 1. I did NOT rewrite existing group_messages rows from opted-out users, because the README rules out changing other users' data. If wanted, the one-off is `update group_messages set meta = meta - 'oz' - 'goal' where kind='system' and meta->>'type'='goal' and user_id in (select id from profiles where not friends_can_view_summary)`. The challenge-consent copy (the get_challenges note) is left for builder/design as a UI change.
- 2026-12-29 00:30 bug_hunter: re-verified in a rolled-back transaction with qa2. Crossing the goal with sharing off gives 0 goal posts, and with sharing on gives 1. Looks good from my side.
- 2026-12-29 01:03 verifier: DONE. Two rolled-back passes: qa-verifier-1 was added to the demo group 3edb217e in replica mode, then crossed its 112 oz goal with a 150 oz entry in origin mode. With friends_can_view_summary=false there were 0 goal posts. With true there was 1 post, meta {oz:174, goal:112}, so behavior with sharing on is unchanged. Not re-checked: get_challenges oz visibility (bug_hunter's related note), which is out of scope here.
