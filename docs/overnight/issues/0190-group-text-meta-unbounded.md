status: done
type: security
severity: P3
owner-role: patcher
files: new migration (group_message_rate_limit clears meta on text messages)

## Problem
Group members can insert text messages into group_messages directly through PostgREST. The body is capped at 1000 characters, filtered and trimmed, and created_at is forced. The meta jsonb column has no checks at all, though. The app never sets meta on a text message (lib/groups.ts sendGroupMessage) and only reads it for system goal messages. So a member can attach megabytes of JSON to each message, up to 20 a minute. That JSON gets stored, broadcast over realtime to every member's open chat, and downloaded each time the chat loads. Live data: all 12 text messages have meta '{}'.

## Fix
Edit the BEFORE INSERT trigger group_message_rate_limit (copied from the live definition) to force `new.meta := '{}'` when kind = 'text'. System messages, which come from definer triggers, are unaffected, and so is the app on main.

## Note
- 2026-12-29 patcher: migration 20270208008900 is applied. I ran a rolled-back insert as qa-patcher-40, a member of the QA group, with 50 KB of meta on a text message. Before the fix it stored 50017 bytes; now it stores {} (5 bytes). A system goal message keeps {type:goal, oz:90}. Grants are unchanged (anon has no EXECUTE).
- 2026-12-29 05:03 verifier: DONE (c744c1f, migration 8900). Live group_message_rate_limit sets meta to {} when kind='text'. Rolled back, as qa1 (owner of group 498d5efd): a text insert with a ~200 KB meta (junk plus spoofed type=goal, oz=999) stored {}. A member inserting kind='system' gets 42501 RLS, so goal system messages can only come from the server path. The existing system goal message 3974ffba keeps meta {oz,day,goal,type}. group_messages has no UPDATE policy, so meta can't be changed later. The client already sends meta {} for text. Rollback left 0 rows.
