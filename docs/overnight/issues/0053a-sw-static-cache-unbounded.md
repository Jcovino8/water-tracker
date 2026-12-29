status: review
type: bug
severity: P3
owner-role: patcher
files: public/sw.js

## Problem
The service worker caches every `/_next/static/*` response cache-first in a single cache named `tally-v2`. That name never changes between deploys, so the activate handler never deletes old entries. Every deploy adds a new set of content-hashed chunks, and the old ones stay forever. On an iPhone home-screen PWA, storage grows with each release (several MB per deploy), and iOS can evict the whole origin's storage under pressure, which also wipes localStorage (including the offline outbox, see 0039, and the Supabase session).

## Proposed fix
Either:
- Split into `pages-v2` and `static-<BUILD_ID>` caches. Inject the build ID at build time (for example, serve sw.js from a route handler that includes `process.env.NEXT_PUBLIC_BUILD_ID`), and on activate delete any `static-*` that isn't current. Or:
- Keep one cache, and on activate (or on each navigation response) prune `/_next/static/` entries that the current HTML doesn't reference. Simplest is a cap: keep the newest 150 static entries, deleting the oldest by insertion order (`cache.keys()` order).

## Acceptance criteria
- After two deploys, `caches.open(...).keys()` holds only the current build's static assets plus the shell pages.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.
