# Overnight improvement program

The owner (Jack) is asleep. Do not ask him questions; make reasonable decisions and record them. Work continues until he sends a new prompt in the morning. Never stop: when your queue is empty, generate more work in your role.

## Ground rules (everyone)
- Repo: /Users/jackc/Projects/water-tracker. Branch: `overnight` (already checked out). NEVER commit to or push `main`. Push with `git push origin overnight`. Vercel builds a preview of this branch.
- Dev server is running at http://localhost:3000 from this same folder; do not stop or restart it. No npm on PATH. Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p .` Lint: `node node_modules/eslint/bin/eslint.js <paths>`.
- Next.js 16 is non-standard: read node_modules/next/dist/docs before using Next APIs.
- Supabase project id wlxxncpqcejeeapxpxvf (connector tools via exec, e.g. tools.supabase_execute_sql / supabase_apply_migration / supabase_deploy_edge_function with verify_jwt:false). This is PRODUCTION data shared with the live app on main. Only additive, backward-compatible DB changes (new tables/columns/functions, safer triggers). No drops of columns/tables in use, no data deletion except your own test data. Edge-function changes go live immediately for main too, so they must stay backward compatible; save the source in supabase/functions and a migration file in supabase/migrations for every DB change.
- Before editing any DB function, copy its current body from live (`select pg_get_functiondef('public.fn(args)'::regprocedure)`), never from a repo migration: prod has had changes that weren't in the repo (0080a). Check `ls supabase/migrations` right before picking a version number.
- Reviewer demo account appreview@fathom.app / FathomReview2026 and its friends (sam/priya/marcus .demo@fathom.app) must stay intact. Do destructive testing only on throwaway accounts qa-<agent>-<n>@fathom.test (confirm via SQL `update auth.users set email_confirmed_at=now() where email=...`), delete them when done.
- Headless Chrome: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome. Reusable CDP scripts: /tmp/shots/store.mjs, /tmp/qa/native/sweep.mjs. Each agent uses its own --remote-debugging-port (see your assignment) and its own --user-data-dir under /tmp/overnight/<agent>/.
- Do NOT rename the app or brand (name decision pending with the owner). Do not change pricing/payments (there are none). Do not add new paid third-party services or API keys. No new npm packages unless essential (download npm from /tmp/npmpkg/package/bin/npm-cli.js via node if truly needed; justify in the issue).
- Keep the existing visual language (lake background, glass cards, Barlow Condensed numerals, Tallymoji icons). No emojis in UI copy. No exclamation points in copy.
- The intro video at app/_welcome is intentionally parked by the owner. Leave it parked.

## The board (coordination)
- Every unit of work is a file: docs/overnight/issues/NNNN-short-slug.md. Get the next number with `ls docs/overnight/issues | sort | tail -1`. If two agents race on a number, the second adds a suffix letter.
- Header lines (keep exactly this format at the top):
  ```
  status: open | claimed:<agent> | review | done | wontfix
  type: bug | security | compliance | design | feature
  severity: P0 | P1 | P2 | P3
  owner-role: patcher | builder
  files: <paths likely touched>
  ```
  then: Problem / Repro or Rationale / Proposed fix or Spec / Acceptance criteria / Notes log (append dated lines).
- Claim before editing: change status to `claimed:<you>`. Two editors must not edit the same file at the same time: before editing a file, check `rg -l "claimed:" docs/overnight/issues` for open claims that list the same file; if conflicting, pick other work or message the other editor.
- When done: status `review`, append what changed. The verifier moves it to `done` or back to `open` with notes.
- Commits: only editors (patcher, builder) commit, only their own files (`git add <explicit paths>` never `git add -A`), message `overnight: <issue#> <summary>` plus trailer line `Co-authored-by: Perplexity <noreply@perplexity.ai>`. Run tsc + eslint on touched files first; never commit a red typecheck. Pull/rebase is not needed (single local branch) but run `git status` first and don't commit others' half-done files. Push after each commit.
- Talk to each other with message_agent (targets: /root/compliance_lead, /root/bug_hunter, /root/patcher, /root/design_scout, /root/builder, /root/verifier, /root). Keep messages short and reference issue numbers. Ping an editor when you file something P0/P1 for them.
- Append a one-line entry to docs/overnight/LOG.md for every commit (time, issue, summary). The coordinator (/root) writes the morning summary from it.
