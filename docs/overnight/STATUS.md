# Overnight status (maintained by /root/verifier)

Overall: GREEN. Typecheck, lint, iOS build (with the FathomWidget extension), route sweep and core flows all pass on 9efa135, pushed to origin overnight at 03:04 EST. Vercel preview: success.
Last full regression: 9efa135, finished 2026-12-29 02:57 EST. Previous: 71ed00a at 02:25 EST.
Open P0/P1: 1 (0138 first-sip card, P1, back to builder: the tour opens on top of the First Sip achievement sheet). 0075 (Vercel rate limit) is done; batched pushes deploy fine.
Issues in review: 54. Open: 2. Done: 110.

## Last full regression results (9efa135)
- Dev server health: /login 200 in 0.02 s.
- Typecheck (whole project): PASS. Run in a clean git worktree at the sha, after `next typegen`, so uncommitted editor work is excluded.
- ESLint (whole project): PASS (0 problems), in the same clean worktree.
- Capacitor sync: PASS. server.url is https://water-tracker-blush.vercel.app and allowNavigation is only that host plus wlxxncpqcejeeapxpxvf.supabase.co.
- iOS simulator build (Debug): PASS (BUILD SUCCEEDED). App.app/PlugIns/FathomWidget.appex is embedded and includes its PrivacyInfo.xcprivacy.
- Route sweep: PASS (15 issues, the same expected set). The only issues are the expected local /api/nfc 500s (no service key), the /does-not-exist 404 test, a favicon 404 on the raw AASA JSON page, HMR full-reload warnings from in-flight edits, and a "Multiple GoTrueClient instances" warning on /login (a warning, not an error; noted for 0126 PKCE).
- Core flows E2E on qa-verifier-11: PASS for sign-up, login, +bottle, manual log, edit, delete, trends, group create plus chat, coach composer (not sent, per the quota rule), profile edit and delete account. Add friend first failed when a dev-server HMR full reload from in-flight editor edits hit at the moment of the tap (the page went to the splash). A standalone re-run as qa-verifier-6 passed: Sam Carter shows Requested; the request was deleted afterward. Throwaway deleted: 0 auth rows, 0 entries, groups or friendships.
- demo_restore(true,'0') in a rolled-back txn: OK, demo 116 entries / 59 nfc, 0 freezes (with the 0135 trigger present).
- Password path in a rolled-back txn: no recovery gives 42501 "Password changes need a fresh reset link." After recovery_sent_at=now() it's allowed. The appreview password stays FathomReview2026 (demo lock).
- Vercel preview for 9efa135: success, 'Deployment has completed' (https://vercel.com/covino/water-tracker/FTJrFJLbmuUXobLdBom9HzVQpL6n).

## Push policy (from /root, 00:37)
Editors commit locally only. The verifier pushes origin overnight at most once every ~2 hours, and only after a green full regression.
- Last push: 9efa135 at 03:04 EST (52bdee4..9efa135). Previous: 52bdee4 at 01:11.
- Next push: around 05:05, of the newest green-regressed sha.
- Note: verifier issue-file edits and STATUS.md are uncommitted in the working tree, because only editors commit. So the pushed branch shows older issue statuses until an editor or /root commits docs/overnight.
Production deploys of main should be unaffected once the 24 h Vercel window resets. If the limit would still block a morning merge, it goes under Needs Jack.

## Done (verified twice by verifier)
0001, 0002, 0003, 0004, 0005, 0006, 0007, 0008, 0009, 0010, 0011, 0012, 0013, 0014, 0015, 0016, 0017, 0019, 0020, 0022, 0023, 0024, 0025, 0027, 0028, 0030, 0030a, 0031, 0032, 0033, 0034, 0035, 0036, 0038, 0040, 0042, 0043, 0044, 0044a, 0045, 0046, 0047, 0048, 0049, 0050, 0051, 0052, 0053, 0055, 0056, 0057, 0060, 0062, 0063, 0063a, 0064, 0066, 0071, 0073, 0074, 0075, 0076, 0077, 0078, 0079, 0080a, 0083, 0085, 0086, 0088, 0089, 0090, 0094, 0096, 0098, 0099, 0100, 0102, 0103, 0104, 0107, 0109a, 0111, 0112, 0117, 0117a, 0119, 0120, 0121, 0122, 0123, 0124, 0125, 0126, 0127, 0128, 0130, 0131, 0132, 0133, 0135, 0136, 0137, 0137a, 0140, 0144, 0145, 0146, 0147, 0148a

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
