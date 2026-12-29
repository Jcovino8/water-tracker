status: done
type: feature
severity: P2
owner-role: builder
files: app/(app)/groups/[id]/page.tsx (hero header, Chat tab ~388 system rows), lib/groups.ts, new additive migration (group_message_cheers)

## Problem
Demo group Chat tab (shot: /tmp/overnight/design_scout/shots/gc_chat.png):
1. **The hero eats the chat.** The photo header plus tabs take ~245 of 932 pt before the first message, and the composer and tab bar take another ~190. On the Chat tab only ~4 bubbles fit, which is half of what iMessage or WhatsApp show. The hero is right for the Leaderboard tab and wrong for a conversation.
2. **Goal moments are read-only.** "You hit your daily goal · 96 oz" is the most motivating thing in the chat, but nobody can react without typing a message. Strava's one-tap kudos is the reference: low effort, positive, no spam, no notification storm.

## Spec
### A. Compact header on the Chat tab
- When `tab === "chat"`, the hero collapses to a 56 pt glass bar: back button, group name (num, 20px, uppercase, truncate), member count `4 members` (text-[0.75rem] text-ink-3), and the edit button. The tabs stay directly under it.
- Animate the height with the existing motion (layout), and respect reduceMotion (instant).
- Leaderboard and Members keep the full hero.
- Acceptance: at 430x932, the demo Chat tab shows all 5 items (4 bubbles plus the goal row) with room to spare. Shot.

### B. Cheer a goal moment
- On each `kind === "system" && meta.type === "goal"` row that isn't yours: a trailing pill button `Cheer` (Moji `party` at 16px plus the text, h-8, rounded-full, border-line bg-surface-2). When tapped, the pill becomes `Cheered` (text-hydro, disabled) with a light haptic.
- Below or inline on every goal row (including your own): when cheers > 0, show up to 3 overlapping 18px avatars plus `{n} cheered` (text-[0.75rem] text-ink-3). Tapping it lists the names in a small sheet.
- Data: additive table `group_message_cheers (message_id uuid references group_messages on delete cascade, user_id uuid references profiles on delete cascade, created_at timestamptz default now(), primary key (message_id, user_id))`. RLS: select for members of the message's group, insert own row only when a member and the message is a goal system row not authored about yourself, and delete own. Add it to the realtime publication if group_messages is in it, so counts update live.
- **No push notifications** for cheers (the no-spam rule). The person cheered sees the count in chat. Optional (skip if over budget): one in-app toast the next time they open the group, `Sam and 2 others cheered your goal`.
- Respect blocks: hide cheers from blocked users in the avatar list and count.

## States
- Cheer in flight: optimistic `Cheered`. On error, revert and toast `Couldn't send that cheer`.
- Not a member any more or a removed message: the button is hidden.

## Acceptance criteria
- As qa-A in a qa group with qa-B: qa-B's goal row shows Cheer. After tapping it, qa-A sees "Cheered" and qa-B's view shows "1 cheered" with qa-A's avatar, live or on reload. Shots.
- You can't cheer your own goal row (no button, and RLS rejects a direct insert).
- No new push rows (check coach_push / notifications tables are unchanged).
- Demo group data is unchanged, so don't cheer as the demo account. Use qa accounts and delete them afterwards.

## Notes log
- 2026-12-29 03:52 design_scout: filed from the demo group chat (social motivation without spam).
- 2026-12-29 03:58 design_scout: shots pass, design accepts. Compact bar, Cheer/Cheered and "1 cheered" all read well, and there is no Cheer on own goal rows. Nit (optional): with the Cheer pill beside it, the goal row wraps its time onto a second line ("3:39 / AM"). Use whitespace-nowrap on the time.
- 2026-12-29 04:02 EST verifier: DONE (v0159.mjs, 3 fresh-profile runs on my own group 'QA Verifier Invite', qa1 owner and qa6). I inserted 100 oz for qa6 to post a goal system row. As qa1, the Chat tab shows a 56px blurred top bar and qa6's row shows 'Cheer QA'. After tapping: 'Cheered QA' and '1 cheered. Show who'. As qa6, the own goal row shows a QV avatar and '1 cheered' with no Cheer button, and there's a Cheer on qa1's row. SQL as qa6, rolled back: a cheer on own goal gives 42501 'You can only cheer a friend's goal.'; a spoofed user_id (sam) gives an RLS violation; a legit cheer on qa1's goal inserts. The trigger sets group_id from the message, so the client can't misfile it. coach_notifications stayed at 12 (no push). Demo not touched. Cleanup: cheer, goal row and entry deleted.
