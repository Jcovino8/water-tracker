status: review
type: bug
severity: P2
owner-role: patcher
files: supabase/migrations (guard_water_entry_cap, log_nfc_tap), app/api/nfc/tap/route.ts, app/api/nfc/tags/route.ts

## Problem
The 400 oz/day cap and the 60-per-hour limit never apply to NFC taps. app/api/nfc/tap calls log_nfc_tap with the service-role client. log_nfc_tap is SECURITY DEFINER, so inside it current_user is the owner (postgres) and auth.uid() is null. The guard's first line, even after the 0090 change,
`if current_user not in ('authenticated','anon') and auth.uid() is null then return new; end if;`
returns early, so every NFC insert skips both checks.

No chip is needed. POST /api/nfc/tags with no secureChipUid creates a static (non-SDM) tag and returns the raw token, up to 20 active tags at up to 200 oz each. Then POST /api/nfc/tap {token} logs a full bottle each time, limited only by the per-tag 20 s cooldown. That's 20 tags × 180 taps/h × the bottle size, all from curl. Anyone can top the friends leaderboard, crew, group week totals and challenges (the same integrity goal as 0043, 0059 and 0090). The route has no rate limit either.

## Repro
Rolled back, as postgres, which matches the definer context the service role reaches:
1. Insert an nfc_tags row for qa1 (default_amount_oz 100).
2. As authenticated qa1, fill today to 400 oz with manual entries. Another manual insert would fail.
3. With claims role=service_role, call `log_nfc_tap(qa1, hash)`, which returns logged. Move last_scanned_at back 1 min and call again: logged.
4. Today's local_day total is 600 oz: `RESULT tap1=logged tap2=logged total=600.0`.

## Proposed fix
- Make the guard depend on the row, not the caller. Enforce it for `new.source in ('manual','nfc','quick','shortcut')`, meaning anything a user can trigger, whatever the role. Let trusted bulk paths (demo_restore/demo_topup, health imports) opt out explicitly with `set_config('fathom.skip_cap','on',true)` and check `current_setting('fathom.skip_cap', true) = 'on'`.
- In log_nfc_tap, catch the P0001 from the insert and return `{status:'cap'}`, and add `cap: { status: 429, message: "That's more than a day's worth. Nothing was logged." }` to MESSAGES in tap/route.ts.
- Optional: limit static tag creation (for example 5 per day) and the tap route per user.

## Acceptance criteria
- Repeating the repro, tap1 returns cap and the total stays at 400.
- Demo restore and topup and health sync still work (they opt out).
- More than 60 NFC logs in an hour are rejected.

## Notes log
- 2026-12-29 bug_hunter: found reviewing the NFC route after 0090. Reproduced in a rolled-back transaction, with no tag or entries left behind. There are 0 active tags live today, but the attack needs no chip.
- 2026-12-29 patcher: migration 20270208003400_nfc_tap_daily_cap.sql is live. guard_water_entry_cap now applies to every insert unless the transaction sets fathom.skip_cap=on. That isn't client-reachable, since PostgREST only sets request.* GUCs. demo_topup opts out. demo_restore already disables user triggers, but now re-enables water_entries_aa_local_day so snapshot rows get local_day (this fixes a latent 0088 NOT NULL break). log_nfc_tap catches P0001 and returns status cap or rate. tap/route.ts maps both to 429 'Nothing was logged.' and the /nfc page shows 'Tap not logged' plus the message; main's route falls back to 500 'Unable to log this tap.', which is still safe. Rolled-back proof (sam, 400 oz, 100 oz tag, service_role claims): before the fix tap1/tap2 logged and the total was 600; after, cap/cap and the total is 400. 60 logs in the hour gives rate. demo_topup ok. demo_restore(true) after deleting marcus restored 115 entries with 0 null local_day. The update guard keeps its signed-in gate. Not done: static-tag creation limits and the per-route rate limit (optional).
