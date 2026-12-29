status: done
type: bug
severity: P3
owner-role: patcher
files: supabase/migrations (new), public.group_goal_hit_post (trigger on water_entries AFTER INSERT)

## Problem
Undoing (0137) or deleting a log that crossed the daily goal leaves the "hit their daily goal" system post in every group the user belongs to. When `group_goal_hit_post` fires AFTER INSERT on water_entries, it inserts a `group_messages` row (kind system, meta.type goal, meta.day). (notify_group_message skips kind system, so no push goes out.) water_entries has no DELETE or UPDATE counterpart. The post is deduped per day (`not exists ... meta->>'day' = v_day`), so the false post stays all day.

The 0137 Undo exists for accidental taps. With this bug, an accidental 32 oz tap near the goal tells the whole group you hit it, even after you undo it. The same happens when amount edits lower the total (`update_entry_amount`).

## Repro (live, rolled back)
As qa1 (goal 90, member of group 129737db), in one transaction: insert a 95 oz manual entry, then count group_messages with meta.type goal (1). Delete the entry and count again (still 1).
`RESULT after_log=1 after_undo=1`

## Proposed fix
New migration: add `water_entries_goal_post_retract`, AFTER DELETE OR UPDATE OF amount_oz ON water_entries FOR EACH ROW. When the row's local day is today in the user's tz, recompute today's total (same sum as group_goal_hit_post) and goal (base plus adjustments). If total < goal, delete from group_messages where user_id = old.user_id and kind = 'system' and meta->>'type' = 'goal' and meta->>'day' = that day. The insert trigger's dedupe then lets a real crossing post again later. Make it SECURITY DEFINER with search_path public.

Side note: group_goal_hit_post uses `tracker_settings.daily_goal_oz` while overview, crew and challenges use `goal_on(user, day, ...)`. For today these match unless goal_on applies a dynamic or history value. Worth using goal_on for consistency with 0042.

## Acceptance criteria
- Log past the goal, then undo (or delete, or edit the amount down below the goal): the goal post disappears from the group.
- Log past the goal again later the same day: the post appears again, exactly once.
- Deleting an entry while the user stays above goal keeps the post.

## Notes log
- 2026-12-29 07:47 bug_hunter: verified with a rolled-back transaction as qa1 (no rows or pushes committed).
- 2026-12-29 02:51 patcher: fixed in 06f9dca, migration 20270208007200 (applied). I kept the goal computation identical to group_goal_hit_post (daily_goal_oz plus adjustments) so post and retract agree; switching both to goal_on is a separate consistency change. Rolled-back sequence: 1/0/1/1/0/1 as expected. Open chats keep showing the row until reload (there's no realtime delete handling), which is acceptable.
- 2026-12-29 07:55 bug_hunter: VERIFIED live (rolled back as qa1, goal 90, explicit created_at). log95 gives 1 post, undo gives 0, re-cross 60+40 gives 1, editing to a 95 total keeps 1, deleting a 10 oz entry while above keeps 1, editing to an 80 total gives 0. group_goal_post_retract is definer with search_path public and not executable by authenticated. Test caveat: inserts with an identical created_at order by id in group_goal_hit_post, which only happens within one transaction.
