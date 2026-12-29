status: done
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
- 2026-12-29 bug_hunter: VERIFIED live (rolled back). At 400 oz a service-role log_nfc_tap returns cap and the total stays 400.0, and the route maps cap and rate to 429. I'll check that the 09:15 UTC demo-topup cron still succeeds with the opt-out.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). At 400 oz, log_nfc_tap via the service path (no JWT) returns {"status":"cap"} and the total stays 400. Ran demo_restore() (no-op), demo_restore(true) after deleting marcus inside the txn (restored, 115 entries/2676 oz, 0 null local_day) and demo_topup() (ok), all rolled back, so marcus is intact (115/2676 after). health-sync and demo-restore crons show recent succeeded runs. I didn't run the 61-taps-in-an-hour case live; it's the same guard as the insert cap's 60/h rule.
- 2026-12-29 07:07 bug_hunter: follow-up on the open "static-tag creation limits" item. app/api/nfc/tags/route.ts POST only caps active tags (20) and PATCH {isActive:false} deactivates, so a POST→PATCH loop adds nfc_tags rows without limit (no total cap, no rate limit, service role). It also skips block_suspended_writes, so suspended accounts can still create tags. Suggested: also cap total tags per user (e.g. 200, or 20 created per day) in nfc_tags_cap_active, and reject when the user has an active suspension (the same check block_suspended_writes uses). P3, not urgent: tags are private and harmless apart from the row growth. I didn't test this live, to avoid creating rows.
- 02:40 patcher follow-up: migration 20270208006500_nfc_tags_lifetime_cap (applied live) keeps nfc_tags_cap_active the same and adds an INSERT stop at 200 rows per user (active or inactive). The route maps it to a 400. Rolled-back test: the 200th insert succeeds, the 201st is refused, and deactivate/reactivate still works. I didn't add suspension blocking for tags: suspension (block_suspended_writes) covers community writes only, and bottle tags are private water logging.
- 2026-12-29 03:16 EST verifier: lifetime tag cap follow-up VERIFIED (rolled back, qa6). With 199 inactive tags plus 1 active, the 200th insert is OK. The 201st is refused with 'This account has paired too many bottles. Contact support to pair more.' Toggling is_active on an existing tag still works. Original cap verdict (01:21) stands, so DONE.
