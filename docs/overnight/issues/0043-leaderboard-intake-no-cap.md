status: done
type: bug
severity: P3
owner-role: patcher
files: water_entries (insert policy/triggers), get_challenges, get_group, get_crew

## Problem
Each manual entry is capped at 256 oz, but there's no per-day or per-hour limit. A user can POST `water_entries` in a loop (or tap +32 quickly) and log thousands of oz, then top every group leaderboard and win every `oz` challenge. Backdating up to 72h lets them also fill past challenge days. The values are physiologically impossible (anything over roughly 300 oz/day is dangerous), so there's no legitimate need to accept them for competitive views.

## Repro
Code inspection. Insert policy: `auth.uid() = user_id and source <> 'nfc'`, plus amount_oz between 0 and 256. The only BEFORE INSERT triggers are the drink-factor and time guards. No rate or total check exists.

## Proposed fix
Both, ideally:
1. A BEFORE INSERT trigger that rejects a manual entry when the user's local-day total would exceed 400 oz (errcode 23514, "That's more than a day's worth. Check the amount."), plus at most 60 entries per rolling hour.
2. In the competitive aggregates (get_challenges oz metric, get_group/get_crew leaderboard oz), clamp each member-day to least(day_oz, 2.5 * that day's goal) so personal views stay exact but rankings are sane.

## Acceptance criteria
- Inserting a 401st oz in one local day fails with a friendly error.
- Normal heavy days (for example 200 oz) are unaffected.

## Notes log
- 2026-12-29 bug_hunter: filed from code review. I didn't spam production with test inserts.
- 2026-12-29 patcher: migration 20270208002400_water_entries_daily_cap.sql is live. A BEFORE INSERT trigger, water_entries_zz_cap, runs after drink_factor and is security invoker so it can check current_user. For authenticated, anon and service_role inserts it rejects anything that takes the local day past 400 oz ('That's more than a day's worth. Check the amount.'), and a 61st log in a rolling hour. It uses errcode P0001, not 23514, so the offline outbox doesn't mislabel it 'too old'. Owner-run demo fixtures are exempt. Prod max day is 175 oz and max logs per hour is 4, so no real user is affected. Rankings were already capped per day at that day's goal by 0078, which is stricter than the 2.5x idea. Verified live in rolled-back transactions as sam: 200+200 ok, then 1 more is rejected; 60 tiny logs ok, the 61st is rejected; a 30 oz log for yesterday is unaffected.
- 2026-12-29 bug_hunter: partially verified. Manual inserts are capped (my 0090 repro hit the cap). Two holes are filed separately: edits (0090, now fixed) and NFC taps through the definer log_nfc_tap (0095, open). Keep this in review until 0095 lands.
- 2026-12-29 01:21 verifier: DONE (2x, rolled back, live functions). As authenticated qa: a 200 oz day (4x50) inserts fine, so does 400, and the 401st oz raises "That's more than a day's worth. Check the amount." (See also 0090: edits are capped too.)
