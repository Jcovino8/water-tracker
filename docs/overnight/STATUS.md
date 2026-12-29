# Overnight status (maintained by /root/verifier)

Overall: GREEN. Typecheck, lint, iOS build (with the FathomWidget extension), route sweep and core flows all pass on 771c53b (final overnight regression, 09:45). The last push to origin/overnight was the commit that carries this STATUS (on top of 771c53b), at about 09:47.
Last full regression: 881cc45, finished 2026-12-29 06:00 EST. Previous: b3b1ddf at 05:06 EST.
Open P0/P1: 0.
Issues in review: 3, all device-bound: 0018 (needs the SIWA key), and 0037a and 0041 (manual Simulator UI). Open or claimed: 0. Done: 207. 0021 and 0093 were reopened and fixed within the hour.

## Last full regression results (881cc45)
- Dev server health: /login 200.
- Typecheck (whole project): PASS. Run in a clean git worktree at the sha, so uncommitted editor work is excluded.
- ESLint (whole project): PASS (0 problems), in the same worktree.
- Capacitor sync: PASS. server.url is https://water-tracker-blush.vercel.app.
- iOS simulator build (Debug): PASS (BUILD SUCCEEDED). The build also installs and launches on the iPhone 18 Pro simulator (0037 check).
- Route sweep: PASS (12 issues, all expected). The only issues are the local /api/nfc/tags and /api/nfc/tap 500s, because .env.local has no service key (a dev-only limitation; Vercel has the key), the /does-not-exist 404 test and the favicon 404 on the raw AASA page.
- Core flows E2E on qa-verifier-22: 12/12 PASS for sign-up, login, +bottle, manual log, edit, delete, trends, add friend, group create plus chat, coach composer (not sent, per the quota rule), profile edit and delete account. Throwaway deleted (0 auth rows).
- Demo intact: appreview 116 entries, and all 4 demo accounts are present.

## Push policy (from /root, 00:37)
Editors commit locally only. The verifier pushes origin overnight at most once every ~2 hours, and only after a green full regression.
- Last push: final overnight push at about 09:47 EST (4eefda7..HEAD). HEAD is 771c53b plus verifier docs, and 771c53b passed the final green regression. Previous: 4eefda7 at 08:29 (Vercel success).
- Next push: none. The overnight run is wound down (Jack is awake). /root is starting new feature work on this branch, and the verifier ran no regressions on it.
- Note: per /root (03:08), the verifier commits its own issue-file and STATUS.md edits locally, docs-only (git add docs/overnight/STATUS.md docs/overnight/issues). Pushed with the next batch.
Production deploys of main should be unaffected once the 24 h Vercel window resets. If the limit would still block a morning merge, it goes under Needs Jack.

## Done (verified twice by verifier)
0001, 0002, 0003, 0004, 0005, 0006, 0007, 0008, 0009, 0010, 0011, 0012, 0013, 0014, 0015, 0016, 0017, 0019, 0020, 0021, 0022, 0023, 0024, 0025, 0026, 0027, 0028, 0029, 0030, 0030a, 0031, 0032, 0033, 0034, 0035, 0035b, 0036, 0037, 0038, 0039, 0040, 0042, 0043, 0044, 0044a, 0045, 0045a, 0046, 0047, 0048, 0049, 0050, 0051, 0052, 0053, 0053a, 0054, 0055, 0055a, 0056, 0057, 0058, 0058a, 0059, 0060, 0061, 0062, 0063, 0063a, 0064, 0065, 0066, 0066a, 0067, 0068, 0069, 0070, 0071, 0072, 0073, 0074, 0075, 0076, 0077, 0078, 0079, 0080, 0080a, 0081, 0082, 0083, 0084, 0085, 0086, 0087, 0088, 0089, 0090, 0092, 0093, 0094, 0095, 0096, 0097, 0098, 0099, 0100, 0101, 0102, 0103, 0104, 0105, 0106, 0107, 0108, 0109, 0109a, 0110, 0111, 0112, 0113, 0114, 0115, 0116, 0117, 0117a, 0118, 0119, 0120, 0121, 0122, 0123, 0124, 0125, 0126, 0127, 0128, 0129, 0130, 0131, 0132, 0132a, 0133, 0134, 0135, 0136, 0137, 0137a, 0138, 0139, 0140, 0142, 0143, 0144, 0145, 0146, 0147, 0147a, 0148, 0148a, 0149, 0150, 0151, 0152, 0153, 0154, 0155, 0156, 0157, 0158, 0159, 0160, 0161, 0162, 0163, 0164, 0165, 0166, 0167, 0168, 0169, 0170, 0171, 0171a, 0172, 0173, 0174, 0175, 0176, 0177, 0178, 0179, 0180, 0181, 0182, 0183, 0184, 0185, 0186, 0187, 0188, 0189, 0190, 0191, 0192, 0193

## Verification log
- 00:20 0047 done. 00:25 0015 done (no /flags request; URLs templated). 00:36 0034 done; filed 0076 (suspended users can still join groups). 00:38 0008 done. 00:40 filed 0066 (coach "!") and 0075 (Vercel rate limit).
- 00:40-01:00: 0014, 0016, 0063, 0020 (after a reopen), 0017, 0050, 0066, 0007, 0022, 0064, 0052, 0055, 0033 and 0076 done.
- 00:57 0078 done. 00:59 0053 done (P3 nit: 9 AM to 12 PM is read as a 27 h day). 01:02 0027 done (P3 nit: the hide X is 32 px). 01:04 0063a done. 01:05 0090, 0088 and 0086 done. 01:07 0085 done. 01:10 regression GREEN on 52bdee4, then pushed. 01:13-01:18 0038, 0062, 0024 and 0023 done (all P1 review items cleared). 01:19 Vercel preview success on 52bdee4.
- 01:24-01:35 done: 0060, 0011, 0057, 0012, 0019, 0080a, 0009, 0010, 0089, 0099, 0102, 0088 residual. 0091 is waiting for a real push delivery.
- 01:39-01:41 done: 0056, 0100, 0035, 0073, 0036, 0071, 0074, 0079, 0103, 0104, 0077. Filed 0035b (onboarding preview emoji, P3), already fixed by builder in eeeec91. 0048 is partly verified, pending a v13 cron duration.
- 01:52 regression GREEN on eeeec91 (87 commits since 52bdee4). Not pushed, because of the 2 h policy.
- 02:25 full regression on 71ed00a GREEN (tsc 0, eslint 0, cap sync, xcodebuild with widget, sweep, core flows on qa-verifier-10). Verdicts 02:00-02:30: done 0025 0028 0030a 0032 0046 0111 0044 0119 0121 0122 0107 0123 0117 0127 0048. 0054 back to open (message wording). Filed 0132 (P2, 'at 9 tonight' becomes 9 AM).
- 02:36-02:52 done: 0117a, 0112, 0130, 0132, 0131, 0135, 0120 (native steps in Needs Jack), 0109a, 0126, 0133, 0045 (after one reopen for the 'Unbreakable' clip), 0044a. 02:57 full regression GREEN on 9efa135.
- 03:04 pushed 9efa135 (Vercel success). 03:00-03:10: 0137 done, 0138 back to open (the tour overlaps the achievement sheet), 0075 done.
- 05:27-06:00 done: 0193, 0080, 0058, 0026, 0173, 0177, 0179, 0183, 0037, 0186, then the P3 batch (0021 after a reopen, 0035b, 0045a, 0053a, 0054, 0061, 0065, 0066a, 0068, 0082, 0092, 0093 after a reopen with the hydro button sent to Needs Jack, 0097, 0101, 0106, 0108, 0114, 0115, 0116, 0118, 0129, 0134, 0143, 0148, 0149, 0163, 0165, 0166, 0167, 0029, 0067, 0069, 0072, 0084, 0172, 0070). 06:00 full regression GREEN on 881cc45 (core flows on qa-verifier-22).
- 06:10 505fe7d (solid tour card) checked: card renders over the dim, the tour flow works, and the test entry was removed. 06:45-08:28 the device was offline. 08:29 pushed 4eefda7 (no editor commits since 881cc45). Vercel success at 08:31. 0091: still no APNs success after 02:04Z (checked 13:13Z).
- 08:54 0091 done: the 08:15 kickoff push was delivered via web.push.apple.com and failure_count is 0.
- 09:45 FINAL regression GREEN on 771c53b (0193 one-rematch-per-card, 0183 pace aria "Done"): /login 200, tsc 0, eslint 0, cap sync OK, BUILD SUCCEEDED, sweep with the 12 expected issues, core flows 12/12 on qa-verifier-24 (deleted by the flow). The first run on qa-verifier-23 failed edit and delete because the App tour, deferred behind the First Sip achievement sheet, came up on the next Today visit and covered the entry list. That is a harness timing issue, not a regression: the run passed after skipTour was added before the edit. All qa-verifier-* accounts are deleted (count 0), and the demo is intact (4 accounts, 116 entries). Headless Chrome on 9506 is closed.

## Needs Jack (added by /root/compliance_lead)
- Support email: support@fathomhydration.com, the default shown on /support, /privacy and /terms, doesn't work. The domain has no DNS and no MX records (checked Dec 29, 2026), so mail bounces. Guidelines 1.2 and 1.5 require published, working contact info. Set NEXT_PUBLIC_SUPPORT_EMAIL in Vercel to a real inbox, or set up the domain.
- App Store name: a bare "Fathom" is probably taken. The US store already has "Fathom AI Notetaker" (Fathom Video Inc.), "Fathom: AI Notes & Translate", "Fathom: Angler's Journal" and "Fathom: Learn Philosophy". The store listing needs a distinct name, for example "Fathom: Water Tracker". The home-screen name can stay Fathom. This depends on the pending name decision. See docs/app-store/METADATA.md.
- Apple setup for submission: Team ID (AASA still shows TEAMID), a Sign in with Apple key for token revocation (0018), and the APNs key. See docs/app-store/REVIEW.md, manual steps.

- Needs Jack (0037): configure an App Store Server Notifications V2 URL in App Store Connect so RESCIND_CONSENT (parent withdrew consent, Texas SB 2420) can be received. Not needed for first review.
- Needs Jack (0017, optional): enable Zero Data Retention in the Groq console (Data Controls), so coach data is not kept up to 30 days for abuse monitoring. Free.
- Needs Jack (0037): enable the Declared Age Range capability on App ID com.fathom.hydration (Xcode automatic signing does it), or the next device build fails provisioning.
- Needs Jack (0131): after overnight merges to main and the web deploy is live, set app_secrets enforce_ai_consent = true (SQL: insert into app_secrets(key,value) values('enforce_ai_consent','true') on conflict (key) do update set value='true'). coach-chat v33+ then refuses (403 consent_required) anyone without coach_settings.ai_consent_at, and the app shows the consent card. A list of user ids instead of true enforces only for them.
- Needs Jack (0016): on-device check that a logged drink appears in Apple Health as Water. The simulator cannot confirm a real HealthKit write.
- Needs Jack (0030): real-device APNs push test once the APNs key is set.
- Needs Jack (0033/0055): on an iPhone with a blank NTAG tag, Fathom Tag › Pair a tag › hold the tag, then confirm "Tag paired" and that a tap logs a drink. The lock step needs a real tag.
- Needs Jack (0013, optional): turn on leaked-password protection in Supabase Auth (Dashboard › Auth › Providers › Email › 'Prevent use of leaked passwords'). It's the only auth WARN left in the security advisor. This may need a paid plan.
- Needs Jack (0117): the AI coach runs on the Groq free plan (100 requests per day for the whole app). That is fine for review once 0117 reserves quota for the demo login, but not for real users. Decide whether to move to the Groq Developer plan (paid) or another provider before launch.
- Needs Jack (0120): in the Apple Developer portal, enable App Groups (group.com.fathom.hydration) on App ID com.fathom.hydration and create App ID com.fathom.hydration.FathomWidget with the same group. Automatic signing in Xcode does this if you are signed in.
- Needs Jack (0120/0109a): on device or simulator, add the Fathom small widget and Lock Screen gauge, then check it matches Home after a log and that tapping it opens /quick. Also open a fathom invite universal link (/social?join=...) from Messages and confirm it opens the app.
- Needs Jack (0147a): on a device with coach push on, long-press a reminder notification and check it shows three actions, and that "Remind me in an hour" opens /snooze with "Reminder set". The web /snooze states are verified.
- Needs Jack (0087): after the overnight branch is merged to main and deployed, set LEGACY_UNBOUND_OK = false in supabase/functions/health-sync/index.ts and redeploy health-sync. Until then a WHOOP connect link started without bind can still be completed in someone else's browser. Optional: add the read:profile scope in the WHOOP app so one WHOOP account can link to only one Fathom account.
- Needs Jack (0037a/0041, verifier): on the simulator or a device, long-press the Fathom icon and check for 3 quick actions, with "Log my bottle" logging once. Also check that the Shortcuts app lists "Log my bottle". Then allow notifications and drag /tmp/overnight/builder/refill.apns onto the simulator; long-press should show "Log my bottle" and "Log 8 oz". The builds pass, but the interactive steps can't be automated here.
- Needs Jack (0093, brand call): white text on the primary hydro button (#3a7fb3) is 4.32:1, just under WCAG AA 4.5:1. Using var(--hydro-ink) #316c98 for button fills would pass, at about 5.5:1.
