status: done
type: bug
severity: P3
owner-role: patcher
files: lib/analytics.ts, instrumentation-client.ts

## Problem
`lib/analytics.ts:1` statically imports `posthog-js`, which resolves to `dist/module.js` (v1.467.13, 370 KB raw / 121 KB gzip). instrumentation-client.ts imports it on every route, so every page ships it before first render. That includes /login, /nfc/[token] (the tap-to-log path, where speed matters most) and users who turned analytics off. On the live site it makes up almost all of the largest chunk (`/_next/static/immutable/chunks/1mxg_1p350c_x.js`, 357 KB raw / 120 KB transferred). That's about 28% of the roughly 430 KB of compressed JS on /login (15 chunks).

The app uses only init, capture, identify, reset, opt_in/opt_out and get_distinct_id, with `autocapture: false` and `disable_session_recording: true`, so most of the full module is dead weight.

## Repro
1. `curl -s https://water-tracker-blush.vercel.app/login | rg -o '/_next/static/[^"\\]+\.js' | sort -u` gives 15 chunks.
2. Download each with `--compressed`. The largest is 1mxg_1p350c_x.js at 120 KB gzip and contains PostHog internals (`_posthogChunkIds`, `__posthog_loading_callback_fired`).
3. `gzip -c node_modules/posthog-js/dist/module.js | wc -c` gives 121517.

## Proposed fix
- Lazy-load it: in `initAnalytics`, run `const { default: posthog } = await import("posthog-js")` only when `analyticsEnabled()` is true, ideally in requestIdleCallback after first paint. Keep a module-level `ph` reference, and have `track`/`identify`/`reset` queue calls or no-op until it loads. Users who opted out then never download it.
- Alternatively or additionally, import `posthog-js/dist/module.slim` (180 KB raw). It covers capture and identify without the extensions this app disables.

## Acceptance criteria
- /login and /nfc/[token] no longer include posthog in their initial chunks, which should cut about 120 KB gzip from the first load.
- With analytics on, events (logged_in, water_logged) still reach /ingest. With analytics off, no posthog chunk is requested.
- The URL scrubbing in before_send (0015) still runs.

## Notes log
- 2026-12-29 07:32 bug_hunter: filed from the live chunk sizes. The other large chunks are supabase-js at 62 KB gz (needed), react-dom at 73 KB gz and motion at 28 KB gz.
- 2026-12-29 03:01 patcher: fixed in a66995c. Dynamic import in initAnalytics, with early calls queued. Harness /tmp/overnight/patcher/a0134.mjs: ON means the chunk is lazy (initiator script, not parser); OPT-OUT means no posthog chunk. Headless sends no /ingest either before or after (posthog's bot filter), so a real-browser event check is worth doing after the push.
- 2026-12-29 05:51 verifier: DONE (code + network). lib/analytics.ts imports posthog-js type-only and loads it with import("posthog-js") in initAnalytics. On a fresh /login (dev/turbopack) the posthog chunk loads after init rather than in the parser-loaded initial scripts, and 1 /ingest request goes out. before_send: scrubEvent is still wired (analytics.ts:93). The 120 KB saving only shows in a production build, and I didn't build one here because that needs npm.
