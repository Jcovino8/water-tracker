status: done
type: feature
severity: P2
owner-role: builder
files: supabase/migrations/<new>_friend_cheers.sql, supabase/functions/coach-push/index.ts, lib/tally.ts, app/(app)/social/page.tsx

## Problem
The only social action is a negative one: "Nudge to drink". The friend sheet offers it even when the friend is already at 107% of goal (demo: Sam Carter), which is spam by definition. And "Remove friend" sits as a full-width red button right under it. Strava's kudos and Apple Fitness's activity-sharing comments show positive, one-tap reinforcement drives far more social retention than reminders.

## Spec
1. DB (additive): `public.cheer_friend(p_friend uuid) returns jsonb`, security definer, same guards style as nudge_friend (migration 20270103000000): must be friends; one cheer per sender->friend per friend-local day; friend must have hit today's goal (use get_hydration_overview_for(p_friend) today_oz >= today_goal_oz) else `{ok:false,error:"They haven't hit today's goal yet."}`; respects quiet hours by still inserting but with delivered=0 so the cron doesn't push it in quiet hours (or simply don't push during quiet hours; in-app only). Inserts coach_notifications kind `cheer`, title `{me} cheered your goal`, body `Nice work today. Keep the streak going.`, url `/social`. Returns `{ok:true,id}`.
   Also `get_crew` additive field per friend `cheered_today boolean` if cheap; otherwise client tracks locally for the session.
2. coach-push: add `"cheer"` to the delivered-by-id list (the user-initiated path used for nudges: kind filter `.eq("kind","nudge")` -> `.in("kind",["nudge","cheer"])`). Backward compatible.
3. UI friend sheet:
   - If friend pct >= 100 (today): primary button `Cheer {first name}` (Moji `party` inside), after success label `Cheered` disabled, toast `Cheer sent`.
   - Else: existing `Nudge to drink`.
   - Private totals (pct null): neither button.
   - Move `Remove friend` to a plain text button at the bottom, ink-3, with the existing confirm; not red full-width.
4. Leaderboard row: friends at >= 100% today get a tiny `Cheer` pill on the right of the ring (36px tall, hit area 44) so it's one tap without opening the sheet; becomes a check after sending.
5. Recipient in-app: Home toast on next load for cheers received since last visit: `{name} cheered your goal` (max one toast; if several, `{n} friends cheered your goal`).

## Acceptance criteria
- Two throwaway accounts as friends; A hits goal; B sees Cheer pill on A; tap -> A gets push (on device) or in-app toast; second tap is disabled; DB rejects a second cheer the same day.
- Friend below goal shows Nudge, not Cheer.
- Demo friends left intact (do not cheer demo users from throwaways that persist).

## Notes log
- 2026-12-29 01:05 design_scout: filed.
- 2026-12-29 02:14 builder (e352457):
  - Migration 20270208006000 is APPLIED live: cheer_friend(uuid) plus get_my_cheers_today(). Guards: friends only, totals shared, one per sender->friend per friend-local day (advisory lock), friend at or over today's goal. Quiet hours or no device are stored as delivered=1, so those cheers stay in-app only. Title "{me} cheered your goal".
  - Tested as appreview->sam in a rolled-back txn: ok, then "You already cheered them today.", and cheered_today returns sam. Below goal gives "They haven't hit today's goal yet."; a non-friend gives "You can only cheer friends."
  - coach-push v18 is DEPLOYED: the action-by-id path accepts nudge|cheer with the same atomic claim (0121), tag tally-cheer (not in REMINDER_TAG, so no log actions).
  - UI: on the Today view, a friend at 100% gets a Cheer pill (36px visual, 44px hit) that turns into a check. The sheet shows "Cheer {first}" with the party moji, then a disabled Cheered state; below goal it shows Nudge; private totals get neither. Remove friend is now a plain ink-3 text button with the confirm.
  - The Home toast reads "{name} cheered your goal" or "{n} friends cheered your goal", once, using a per-device seen marker (the first visit only sets the marker).
  - Also: the Toaster has role=status aria-live=polite (verifier nit).
  - Shots (mocked crew data, no DB writes): /tmp/overnight/builder/shots/0044a_social.png (pill), 0044b_social.png (sent and check), 0044c_social.png (cheer sheet), 0044d_social.png (nudge sheet).
  - Not run: the two-account push end to end. It needs throwaway friends plus a device push.
- 2026-12-29 02:13 EST verifier: DONE. Throwaways qa-verifier-1 (B, 0 of 112) and qa-verifier-9 (A, 128 of 100) were made friends via SQL. (1) B /social, fresh profile: A's row has a Cheer pill and B's own row doesn't. Tapping it gives the toast 'Cheer sent', then the pill becomes 'Cheered Vee Nine' [disabled]. (2) Reloading in a new fresh profile keeps it Cheered [disabled] (get_my_cheers_today). (3) 10 parallel cheer_friend RPCs gave 10x 'You already cheered them today.'. Going from A to B, who's below goal, gave 'They haven't hit today's goal yet.', and the sheet shows 'Nudge to drink'. (4) A's Home gave the in-app toast 'QA Verifier cheered your goal' after a cheer was sent while the device was active. No demo users were touched. P3 notes: (a) takeNewCheers sets the seen marker on a device's first visit, so cheers received before then never toast. (b) A has no push subscription, so the row is inserted delivered=1 and the client's coach-push call returns 404, which logs a console error on cheer and nudge. That's harmless, but the client could skip the 404 log.
