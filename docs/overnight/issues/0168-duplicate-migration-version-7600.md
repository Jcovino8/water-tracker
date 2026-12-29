status: done
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations/20270208007600_get_crew_yesterday.sql, supabase/migrations/20270208007600_group_join_miss_limit.sql

## Problem
Two migration files share version 20270208007600:
- 20270208007600_get_crew_yesterday.sql, added in 85c1e4e (0149)
- 20270208007600_group_join_miss_limit.sql, added in 9049b56 (0151)

The Supabase CLI keys migrations by the numeric prefix (the supabase_migrations.schema_migrations primary key is version). With a duplicate, `supabase db push`, `supabase db reset`, `supabase migration list` and preview branches fail on a schema_migrations_pkey duplicate key, or one file gets treated as already applied and silently skipped. Either way, a fresh database built from the repo can be missing get_crew_yesterday or the group join rate limit (0151). Prod isn't affected right now, because tonight's migrations were applied through the connector under timestamp versions. But the repo is meant to be the source of truth (0080a), and Jack's next CLI deploy or branch would hit this.

## Repro
`ls supabase/migrations | sed 's/_.*//' | sort | uniq -d` prints `20270208007600` (checked 2026-12-29 08:56 UTC on overnight at 7a4a98c).

## Proposed fix
Rename the later file (group_join_miss_limit, 9049b56) to a free version after the current last one, e.g. `20270208007900_group_join_miss_limit.sql`. Its contents are idempotent CREATE OR REPLACE / IF NOT EXISTS, so ordering after 7700/7800 is safe. Check that nothing references the filename. Optionally add a check to the verifier's regression script so it fails on duplicate prefixes: `ls supabase/migrations | sed 's/_.*//' | sort | uniq -d | grep -q . && exit 1`.

## Acceptance criteria
- `ls supabase/migrations | sed 's/_.*//' | sort | uniq -d` prints nothing.
- Both get_crew_yesterday and the group_join_misses table plus join_social_group check are still defined by the repo migrations.

## Notes log
- 2026-12-29 08:56 bug_hunter: filed. Also confirmed tonight that the deployed edge functions match the repo byte for byte (siwa-token differs only by a trailing newline).
- 2026-12-29 03:59 patcher: fixed in f5aa0df. The file moved to version 7900, with a dup check (uniq -d on the version prefix) that comes back empty.
- 2026-12-29 09:21 bug_hunter: VERIFIED. There are no duplicate 14-digit versions in supabase/migrations; 7600 is get_crew_yesterday and 7900 is group_join_miss_limit.
- 2026-12-29 04:29 verifier: DONE (f5aa0df). The uniq -d dup check is empty. 7600 is get_crew_yesterday only. 7900 creates group_join_misses and join_social_group with the miss check, and the latest definition (8300) still uses group_join_misses. Prod has group_join_misses, get_crew_yesterday() and join_social_group referencing group_join_misses. Neither version is in supabase_migrations.schema_migrations, so the rename leaves no history conflict.
