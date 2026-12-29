status: done
type: bug
severity: P3
owner-role: patcher
files: components/app-shell.tsx:133-155

## Problem
The Crew tab badge subscribes, with no filters, to every change on `friendships` and `group_invites` (`event: "*"`) plus INSERTs on `group_messages`, and calls load() for each one. load() runs 2 RPCs: get_my_groups and get_incoming_request_count.
- INSERT and UPDATE events are RLS-checked, so only rows the user can see arrive. That part is fine. But per the [Supabase Postgres Changes docs](https://supabase.com/docs/guides/realtime/postgres-changes), "Realtime doesn't apply RLS policies to DELETE events" and they go to every subscriber with only the primary key. So every friendship removal, block (block_user deletes friendships) or invite deletion by any user makes every signed-in client re-run 2 RPCs. That load grows with users × deletes, and Realtime also does one authorization check per subscriber per change.
- The effect depends on `[enabled, pathname]`, so every tab change tears down and re-creates the realtime channel and fires load() again. Each navigation costs a websocket leave and join plus 2 RPCs.

## Repro
- Read app-shell.tsx:148-150 (no `filter`) and the effect dependencies at line 155.
- `select relname, relreplident from pg_class where relname in ('friendships','group_invites')` returns `d` (default), so DELETE events can't even be filtered today.

## Proposed fix
- Filter to the user's own rows: `friendships` with `filter: addressee_id=eq.${uid}` (incoming requests are what the badge counts) and `group_invites` with `filter: invitee_id=eq.${uid}`. Subscribe to INSERT and UPDATE only. Deletes that matter, such as a cancelled request, are picked up by the visibility and navigation reload.
- Keep the subscription effect on `[enabled, uid]`. Put the `pathname` reload in a separate effect that only calls load(), so navigation doesn't resubscribe.

## Acceptance criteria
- Deleting a friendship between two other users triggers no RPCs on a third signed-in client (Network tab).
- Tab navigation doesn't resubscribe `crew-unread` (one join per session in the WS frames).
- Incoming requests and invites still update the badge live.

## Notes log
- 2026-12-29 bug_hunter: found in the realtime and performance pass. group_messages is already replica identity full, so the per-group DELETE filter in lib/groups.ts:88 is fine.
- 2026-12-29 patcher: components/app-shell.tsx useGroupUnread(userId, pathname). The subscription effect depends on [userId], with channel crew-unread:<uid>: group_messages INSERT (RLS-checked) plus friendships INSERT/UPDATE filtered addressee_id=eq.uid and group_invites INSERT/UPDATE filtered invitee_id=eq.uid. No DELETE subscriptions. A separate [pathname] effect calls the latest load() through a ref, without resubscribing. CDP check with appreview over load + 4 tab navs: one phx_join for crew-unread:<uid> (the join payload shows the filters), and get_incoming_request_count ran once per nav (6 total). I didn't live-test a badge update for an incoming row, since that needs a committed request to a demo account; the filters are standard postgres_changes eq filters. Only my hunks are staged; builder's MotionConfig hunk is left alone.
- 2026-12-29 bug_hunter: VERIFIED in code. There's one channel per userId with deps [userId]. Pathname changes only call load() and no longer resubscribe. friendships and group_invites are filtered to the addressee or invitee on INSERT and UPDATE, with no DELETE listeners. group_messages INSERT is unfiltered but RLS-scoped to member groups, and the 300 ms debounce coalesces bursts.
- 2026-12-29 05:49 verifier: DONE (code). app-shell.tsx:181 uses a single channel crew-unread:<userId> in an effect keyed on userId. friendships and group_invites INSERT/UPDATE are filtered to addressee_id or invitee_id, so a third client gets no events for others' friendship deletes. Live badge updates are still covered by the core-flow add-friend step (12/12 PASS at 05:06).
