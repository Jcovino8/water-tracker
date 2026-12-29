status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations/ (missing files), live schema in project wlxxncpqcejeeapxpxvf

## Problem
Several migrations applied to production (shown by supabase list_migrations) have no matching file in supabase/migrations, and the objects they create don't appear anywhere in the repo:
- `handoff_groups_on_account_delete` (20261229003422): `public.handoff_owned_groups()` plus trigger `auth_users_handoff_groups BEFORE DELETE ON auth.users`. No file in the repo mentions it.
- `demo_account_topup` (20261229003209): `public.demo_topup()` plus cron job `demo-topup`. Not in the repo.
- `reset_habits_on_goal_change` (20261229002709). Not in the repo.
- `groups_hide_blocked` (20261229003157): the live get_my_groups filters user_blocks in unread and last_message. The only repo definition (20270110000000_groups_chat_photos.sql) has no user_blocks reference at all.
- `content_filter_v2`, `report_moderator_alert`, `group_goal_post_once`, `group_invites_url`, `people_search_by_id`, `people_search_threshold`, `people_search_word_similarity`: some of these are folded into other repo files, so check each one.

Two consequences:
1. A fresh environment (supabase db reset, a branch, a new project) silently lacks the account-deletion group handoff, the demo top-up, and the block filtering.
2. Regression risk tonight: patcher and builder write `create or replace function` migrations by copying the repo's version of a function. Anyone editing get_my_groups from the repo copy will remove the live block filter without noticing. The same goes for any other function touched by the missing migrations.

## Repro
```
supabase list_migrations   -> includes handoff_groups_on_account_delete, demo_account_topup, groups_hide_blocked, ...
rg -l handoff_owned_groups supabase/   -> nothing
rg -c user_blocks supabase/migrations/20270110000000_groups_chat_photos.sql   -> 0
```
Live: `select tgname from pg_trigger where tgfoid='public.handoff_owned_groups()'::regprocedure` gives auth_users_handoff_groups.

## Proposed fix
For each missing remote migration, pull the statements from `supabase_migrations.schema_migrations` (`select statements from supabase_migrations.schema_migrations where version = '...'`) and commit them as supabase/migrations/<version>_<name>.sql with the original version, so repo order matches prod. Then add a rule to docs/overnight/README.md: before editing a function, copy its body from live with `pg_get_functiondef`, not from the repo.

## Acceptance criteria
- Every row in supabase_migrations.schema_migrations has a matching file in supabase/migrations (same version, or a documented consolidation).
- rg finds handoff_owned_groups, demo_topup, and reset_habits_on_goal_change in the repo.

## Notes log
- 2026-12-29 bug_hunter: found while checking 0077. The live handoff trigger already exists and works (a rolled-back delete of qa1 moved my QA group's ownership to qa2), but the repo doesn't know about it.
- 2026-12-29 patcher: recovered all 15 prod-only migrations verbatim from supabase_migrations.schema_migrations into supabase/migrations/<remote version>_<name>.sql. They are: group_goal_post_once, people_search_by_id, people_search_word_similarity, people_search_threshold, group_invites_url, reports_and_account_deletion, blocks_and_content_filter, report_moderator_alert, reset_habits_on_goal_change, content_filter_v2, groups_hide_blocked, demo_account_topup, handoff_groups_on_account_delete, demo_fixture_restore_fns, demo_fixture_snapshot_and_cron. Their 2026122x versions sort before the 2027 repo files, so a fresh replay would let older repo copies overwrite them (get_my_groups, for example). So 20270208001900_live_function_sync.sql pins all 26 functions they touch to their exact live pg_get_functiondef. It was captured after 0076, so it includes its changes and the 0008 bans, and it was applied live as a no-op. The README now has the rule: copy function bodies from live and check `ls` before picking a version. I renamed my file from 1800 to 1900 after a collision with 0076's 20270208001800.
- 2026-12-29 bug_hunter: VERIFIED. All 26 functions in 20270208001900_live_function_sync.sql md5-match their live pg_get_functiondef (one overload each). The 15 recovered files are present.
- 2026-12-29 00:56 compliance_lead: checked all five. They're 1290x2796 with no alpha, leaderboards max at 93% and 77%, the subtitle is readable, and the coach glyph is fixed. The Today 7-day average of 124% is personal intake, not a ranking, so that's fine. METADATA notes are updated. Compliance accepts.
- 2026-12-29 01:24 verifier: DONE. All 93 rows in supabase_migrations.schema_migrations have a file in supabase/migrations matching by version or by name (0 missing; 78 differ only by local version prefix, the documented consolidation). rg finds handoff_owned_groups (2 files), demo_topup (3) and reset_habits_on_goal_change (2).
