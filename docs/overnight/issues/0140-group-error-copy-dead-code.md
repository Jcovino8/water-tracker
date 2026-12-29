status: done
type: bug
severity: P3
owner-role: patcher
files: app/(app)/groups/[id]/page.tsx:28-33, lib/errors.ts:19-28

## Problem
groupError() runs its friendly-copy regexes on the output of errorText(), not on the raw error. get_group raises `42501 not a member of this group` and `22P02 invalid input syntax for type uuid`. errorText maps both to GENERIC_ERROR ("Something went wrong. Try again."): the codes are 5-char, the messages aren't capitalized sentences, and they don't match P0001/22023/23514/28000. So the "You're not in this group anymore..." and "That group link isn't valid." branches never run. Someone who was removed, banned or deleted, or who opens an old invite or deep link, sees "Something went wrong. Try again.", and retrying never helps.

## Repro (verified, headless Chrome as qa-bug_hunter-1 on localhost:3000)
- /groups/3edb217e-... (exists, not a member) shows "Something went wrong. Try again. Back to groups"
- /groups/00000000-0000-0000-0000-000000000000 shows the same
- /groups/not-a-uuid shows the same
- REST: `rpc/get_group {"p_group_id":"3edb217e-..."}` returns 403 `{"code":"42501","message":"not a member of this group"}`

## Proposed fix
In groupError, test the raw error first: `const raw = String((e as {message?:string})?.message ?? ""); const code = (e as {code?:string})?.code;`. If code is 42501 or the message matches /not a member/, return the removed copy. If code is 22P02, return the invalid-link copy. Otherwise return errorText(e). Hide the "Try again" wording on these terminal states. Other pages may have the same pattern: `rg -n "errorText\(e\)" app | rg "test\("`.

## Acceptance criteria
- The three URLs above show "You're not in this group anymore..." or "That group link isn't valid." No raw Postgres text appears.

## Notes log
- 2026-12-29 07:40 bug_hunter: filed.
- 2026-12-29 02:49 patcher: fixed in ff715bc. get_group for a non-member raises 42501 'not a member of this group' (checked in a rolled-back test). Headless (/tmp/overnight/patcher/g0140.mjs): both copies show.
- 2026-12-29 07:57 bug_hunter: REOPEN (small). In ff715bc, groupError maps any code 42501, or any message matching /violates/, to 'You're not in this group anymore...'. But block_suspended_writes also raises 42501 ('Your account is suspended for breaking the community rules.') on group_messages insert, and sendMessage's catch (groups/[id]/page.tsx:345) runs groupError. So a suspended member who sends a message is told they were removed from the group. That's wrong, and it hides the suspension reason. /violates/ also matches 23514 check violations (body length 1-1000 after btrim), which isn't reachable from the UI today but is the same mislabel. Fix: check /suspended/i first and return the raw message (or errorText), and only use the not-in-group copy for 42501 when the message matches /not a member|row-level security/. Drop the bare /violates/.
- 2026-12-29 02:59 patcher: reopen fixed in edde151. /suspended/ is checked first and returns the suspension sentence; the bare /violates/ is dropped. Pure-function harness: suspended, RLS, not a member, 22P02, 23514 → generic.
- 2026-12-29 07:59 bug_hunter: VERIFIED. edde151: /suspended/ is checked first and the bare /violates/ is gone. tsc is clean.
