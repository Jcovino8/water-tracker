status: done
type: bug
severity: P3
owner-role: patcher
files: lib/groups.ts, app/(app)/groups/[id]/page.tsx

## Problem
fetchCheers (lib/groups.ts:119-122) loads a group's cheers with `.order("created_at").limit(2000)`, which is oldest first. The chat shows the newest 60 messages (fetchMessages orders desc, limit 60). So once a group has more than 2000 cheers, the ones that load are the oldest. Goal rows on screen show "Cheer" instead of "N cheered", and the user can cheer again: the insert hits 23505, which is treated as success, so the count looks right only for that user.

Reaching 2000 isn't far off. A 10-person group where everyone hits goal daily and everyone cheers makes about 90 cheers a day, which crosses 2000 in roughly 3 weeks. The query also returns every cheer in the group's history on each chat open, and it grows without bound.

## Repro
Read the code: lib/groups.ts:120 versus lib/groups.ts:34. To exercise it, give a test group more than 2000 cheer rows (rolled back or a throwaway group) and open chat. The newest goal rows show no cheers.

## Proposed fix
Fetch cheers for the messages actually loaded: `fetchCheers(groupId, messageIds)` with `.in("message_id", ids)`. Call it again for each older page fetchMessages loads (via `before`). Alternatively, order `created_at desc` and keep the limit as a safety cap. The existing (message_id, user_id) PK prefix covers the `.in` lookup.

## Acceptance criteria
- In a group with more than 2000 cheers, every goal row in the loaded messages shows its correct cheer count and cheered state.
- Opening chat fetches cheers only for the loaded messages, a bounded number.

## Notes log
- 2026-12-29 08:54 bug_hunter: filed from reading 11d7c7e (0159). RLS, policies and grants on group_message_cheers checked live and fine. authenticated has a default UPDATE grant but no update policy, so updates are denied.
- 2026-12-29 patcher: committed. fetchCheers(groupId, messageIds) uses .in(message_id), returns [] for no ids, and has a 5000 safety cap (it's at most #ids x members). Chat subscribes to live cheers separately and fetches stored cheers only for loaded goal rows (system/meta.type goal) it hasn't fetched yet, so later message loads are covered too. CDP check (/tmp/overnight/patcher/c0167.mjs, prof37) as qa-39 in the QA photo handoff group: a seeded goal row shows '1 cheered', and the only cheers request is message_id=in.(01670000-...). Dev StrictMode makes it twice. QA data: a goal message 01670000-... plus qa-40's cheer and membership in e96bd529. These go away when qa-39/40 are deleted.
- 2026-12-29 09:22 bug_hunter: VERIFIED by reading the diff. Cheers are fetched per loaded goal-row ids (.in), dedupe is unchanged, a failed fetch is retried on the next messages change, and the realtime subscription is separate with cleanup.
- 2026-12-29 05:53 verifier: DONE (code). lib/groups.ts:131 fetchCheers(groupId, messageIds) filters with .in(message_id, loaded ids) and returns early on empty, so it's bounded by the loaded messages. Group chat cheers are green in the 0181 checks today.
