status: done
type: bug
severity: P3
owner-role: patcher
files: public.create_challenge, public.leave_challenge, public.get_challenges, challenges/challenge_members triggers

## Problem
Challenges were left out of the moderation and blocking work:
1. (Withdrawn: `challenges_filter` exists, so names are filtered.)
2. Suspended users can still create challenges. block_suspended_writes is attached to group_messages, friendships, group_invites, coach_notifications, profiles, social_groups, and social_group_members, but not to challenges or challenge_members.
3. Blocks don't apply. are_friends is checked only at creation. After A blocks B (which deletes the friendship), B stays in A's challenges, still sees A's name, avatar, and score in get_challenges standings, and still appears in A's list.
4. The creator can wipe results. leave_challenge deletes the whole challenge when the creator leaves, including mid-race when they're losing and after it's finished (it stays visible for 7 days). Every participant's standings vanish.
5. Head start: starts_at is the creator's local midnight today, so ounces the creator (or anyone) logged earlier today count. Someone at 90 oz at 6 PM can start a "Most ounces" race against friends who are at 0. Also, starts_at uses the creator's tz for everyone (related to 0012).

## Repro
- `select tgname from pg_trigger where tgrelid='public.challenges'::regclass and not tgisinternal` returns only challenges_filter, with no block_suspended_writes.
- create_challenge source: `starts_at = start_day::timestamp at time zone tz` (today 00:00 creator-local).
- leave_challenge source: `if creator then delete from challenges`.

## Proposed fix
1. Attach block_suspended_writes to challenges and challenge_members (insert, and update of status).
2. In get_challenges, filter standings with `not exists (user_blocks either direction between uid and s.user_id)`. In block_user, also delete challenge_members rows that pair the two users in a challenge either one created.
3. leave_challenge: when the creator leaves an active challenge with other joined members, hand the creator role to another joined member and remove only the creator's row. After ends_at, just remove the creator's membership.
4. Start at `now()` (or the next local midnight), not today's midnight. Optionally show "Starts now" in the sheet.

## Acceptance criteria
- A suspended user gets the suspension error from create_challenge.
- After a block, neither user sees the other in challenge standings.
- The creator leaving doesn't delete other participants' results.

## Notes log
- 2026-12-29 bug_hunter: filed from function and trigger review.
- 2026-12-29 bug_hunter: the UI does confirm ("Cancel this challenge for everyone?", challenges.tsx:81), so item 4 is about the creator cancelling mid-race or after the end, not about an accidental tap.

## Fix (patcher, 8b1987b, migration 20270208004700 applied)
- block_suspended_writes now guards challenges (insert) and challenge_members (insert, or an update to joined). Suspended users can't create, invite or accept, but they can still decline or leave.
- block_user removes each side from challenges the other created. get_challenges hides blocked people in either direction in shared third-party challenges.
- leave_challenge: a creator leaving hands the challenge to the earliest joined member. If the challenge is finished, they just leave. It's only deleted when nobody else has joined. The UI shows "Leave" with matching copy in that case.
- create_challenge sets starts_at = now(), so earlier drinks don't count. ends_at is unchanged and stays after starts_at.
- Verified in a rolled-back txn with 4 temp users: S create/accept were rejected, S decline was allowed; after A blocked B, A sees TA,TC and B sees TB,TC in ch2 and ch1 is gone for B; A leaving ch1 made TC the creator with members TC only; A leaving ch3 (no joins) deleted it; starts_at - now = 0s.
- 2026-12-29 05:46 verifier: DONE. I ran a rolled-back test with qa-builder-1 suspended: create_challenge gives 42501 "Your account is suspended for breaking the community rules." (the block_suspended_writes trigger on challenges and challenge_members). get_challenges filters blocks. The block-standings and creator-leave criteria come from the earlier 4-user rolled-back test in the notes, and the 0193 rematch checks just ran green on the same functions.
