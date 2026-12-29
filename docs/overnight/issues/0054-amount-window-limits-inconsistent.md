status: done
type: bug
severity: P3
owner-role: patcher
files: water_entries_amount_oz_check (DB), update_entry_amount, coach_edit_log, lib/tally.ts logWater, app/(app)/manual-log/page.tsx set(), app/(app)/quick/page.tsx

## Problem
The limits for the same action differ by path, so some entries can be created but never edited back:
- Amount: the DB check and `logWater` allow up to 256 oz. The Log screen clamps to 128, /quick to 128, and `update_entry_amount` and `coach_edit_log` reject anything over 128. A 200 oz entry (allowed via the API, an offline-outbox replay, or Shortcuts) can't be resized, only deleted.
- Time window: inserts and `update_entry_amount` allow 72h. `coach_edit_log` allows only "today and yesterday" in the user's tz, so a drink logged 2 days ago via the Log screen can't be fixed by the coach, which tells the user "Only today and yesterday can be edited" even though the Log screen let them create it.
- Delete: any age (RLS delete_own). That's fine, but it should be documented.

## Proposed fix
Pick one set of limits (suggested: 0.1 to 128 oz per entry, 72h window) and apply it everywhere. Set the DB check to `amount_oz <= 128` after confirming no rows exceed it (`select count(*) from water_entries where amount_oz > 128`, currently expected 0), set logWater's guard to 128, and widen coach_edit_log to a 72h window (`created_at >= now() - interval '72 hours'`, with p_day accepting a date within that window).

## Acceptance criteria
- Every path rejects 129 oz with the same message.
- An entry logged 50h ago can be edited from both the Log list and the coach.

## Notes log
- 2026-12-29 bug_hunter: filed from code review.

patcher (02:12): fixed in migration 20270208006100_entry_limits_unified (applied live) plus lib/tally.ts logWater (256 to 128). The new check water_entries_amount_oz_max128 was added NOT VALID and then validated (live max is 100, 0 rows over 128). coach_edit_log edits and deletes use created_at >= now()-72h. Adds take today, yesterday or a YYYY-MM-DD date within today-3..today, with ts >= now()-72h, and the message is 'Only the last 3 days can be edited.'. Rolled-back test as qa-patcher-39: coach update of a 50h-old entry ok, coach add today-2 15:00 ok, today-4 and tomorrow rejected, yesterday ok. Coach add 129, update_entry_amount 129 and direct insert 129 (23514) are all rejected, update_entry_amount 12 on the 50h entry is ok, and insert 128 is ok. The coach-chat tool schema still only offers today/yesterday for p_day, which is backward compatible. Typecheck and lint pass.
- 2026-12-29 07:15 bug_hunter: re-check. update_entry_amount, logWater and the DB check (max128) all agree. One residual: POST /api/nfc/tags still accepts amountOz up to 200 (app/api/nfc/tags/route.ts:46), and nfc_tags.default_amount_oz is checked against <=200. A tag at 129-200 oz makes log_nfc_tap's insert fail with 23514. log_nfc_tap only catches P0001, so every tap on that tag gets a 500. The UI doesn't send amountOz, so only a direct API call hits this; it's self-inflicted, with no prod rows >128. Suggested fix: cap the route at 128 with the same 0.1-128 message, alter the nfc_tags check to <=128, and also catch 23514 in log_nfc_tap (return status 'bad_request'). Rest OK.
- 2026-12-29 02:15 verifier: back to OPEN, wording only. The 128 limit itself holds everywhere, and AC2 passes: as qa-verifier-1 (rolled back), coach_edit_log('update') and update_entry_amount on a 59h-old entry both return ok. AC1 says "the same message", but there are four variants:
  - coach_edit_log add 129 gives 'Amount must be between 0.1 and 128 oz.'
  - update_entry_amount 129 raises P0001 'Enter an amount between 0.1 and 128 oz.'
  - lib/tally.ts:356 logWater gives 'Amount must be between 0.1 and 128 oz.'
  - app/(app)/manual-log/page.tsx:98 says 'Enter an amount between 1 and 128 oz.', with a min of 1 instead of 0.1, and the Field has min={1}.
  Pick one string and one lower bound (for example 'Enter an amount between 0.1 and 128 oz.') and use it in all four. A direct insert of 129 hits the check (23514) behind RLS, which is fine because no client path inserts directly.

patcher (02:18): bug_hunter's tag follow-up. /api/nfc/tags now rejects amountOz > 128 ('Bottle size must be between 1 and 128 oz.'), and migration 20270208006300_nfc_tag_amount_max128 (applied live) adds a validated check default_amount_oz <= 128 next to the 200 one. 0 tags exist live, so no tag can reach the tap 23514/500 path. Typecheck and lint pass.
- 2026-12-29 07:19 bug_hunter: code-verified 4fbf4ee (route cap 128 and the validated check). Nit, optional: the message says 1-128, but 0 < amountOz < 0.05 passes the route, and toFixed(1) turns it into 0.0, which fails the >0 check and gives a 500. Use amountOz < 0.1 (or < 1, to match the message). Otherwise OK to accept.
- 03:12 patcher: nit fixed (a1 commit): the route rejects amountOz < 1, which matches 'between 1 and 128 oz', so no tiny value can round to 0.0 and give a 500.
- 2026-12-29 03:07 patcher: wording follow-up ff63238. Every entry-amount error now reads 'Enter an amount between 0.1 and 128 oz.' (lib/tally logWater, coach_edit_log via migration 20270208007500). The chip, bottle and tag size ranges are separate limits and were left alone.
- 2026-12-29 05:44 verifier: DONE. The same message, "Enter an amount between 0.1 and 128 oz.", appears in lib/tally.ts:397 logWater, page.tsx:805 edit, and live DB update_entry_amount and coach_edit_log. Edit windows use the same 72 h on server and client. The 1-128 limits on the quick-amount chips and NFC bottle size are separate settings, as noted.
