status: done
type: security
severity: P3
owner-role: patcher
files: is_reserved_display_name (DB function, from 0104)

## Problem
The 0104 display-name guard only blocks exact forms of "Fathom [support|team|staff|official|admin|help|moderator|moderation|security]". It still allows:
- "Fathom Coach" and "Coach". The in-app AI coach is the voice users trust most, and a display name shows up in nudge pushes ("Fathom Coach nudged you"), group chat, friend requests and leaderboards.
- Homoglyphs: "Fathоm" with a Cyrillic о, or "Fathom Suppоrt".
- Spaced or decorated forms: "F a t h o m", "Fathom.", "Fathom Support ✓" and "Fathom-Support".

Usernames are much stricter (any "fathom" substring is reserved), so display names are now the easier impersonation path.

## Repro
Run `select u, is_reserved_display_name(u) from unnest(array['Fathom Coach','Coach','Fathоm','F a t h o m'])`. All four return false. I ran this live tonight. Each one would be accepted by profiles_filter and by signup.

## Proposed fix
Normalize before matching: NFKC, lowercase, map common confusables (Cyrillic а е о р с у х і and Greek ο), then strip everything except [a-z]. Then reject when the normalized string contains "fathom", or equals "coach", "fathomcoach", "support", "admin" or "moderator". Keep the existing error copy.

## Acceptance criteria
- "Fathom Coach", "Coach", "Fathоm" (Cyrillic) and "F a t h o m" are rejected as display names. Normal names, including non-Latin ones such as 李明 and José, still pass.

## Notes log
- 2026-12-29 06:57 bug_hunter: follow-up to 0104 (done). Also checked that reserved usernames in signup metadata (the client usernameFrom fallback "fathom###" for names with no Latin letters) fall back cleanly to hydrator### in a rolled-back insert, so signup doesn't break.
- 2026-12-29 06:57 bug_hunter: confirmed through profiles_filter with a rolled-back impersonated qa1 update. display_name "Fathom Coach" is saved, and "Fathom Support" is rejected with 22023 "Pick a different name."
- 2026-12-29 06:57 bug_hunter: wider scope, same fix site (profiles_filter). display_name also accepts control and format characters. A rolled-back qa1 update with 'Sam' + newline + 'Your account is locked' + U+202E (RTL override) + U+200B (zero-width space) was saved as is. Display names go into push titles (nudge_friend: '<name> nudged you', friend requests, group joins), so a newline lets someone add a fake line to another user's lock-screen notification, and RLO reverses the rest of the title. Fix: in profiles_filter and handle_new_user, strip [[:cntrl:]] and Unicode Cf (U+200B-U+200F, U+202A-U+202E, U+2066-U+2069, U+FEFF), collapse whitespace, then run the reserved check. Apply the same to social_groups.name and description, and to group_messages.body for bidi only (keep newlines there).

patcher (02:05): fixed in migration 20270208005500_display_name_normalize (applied live).
- New clean_display_text(): strips cntrl and invisible format characters (U+00AD, U+061C, U+180E, U+200B-200F, U+202A-202E, U+2060-206F, U+FEFF), turns newlines and other whitespace into single spaces, and trims.
- New strip_bidi_controls(): strips only the format and control characters and keeps newlines and tabs.
- is_reserved_display_name: keeps the old regex. It also runs NFKC, lowercase, Cyrillic/Greek look-alikes and 0->o, drops everything except [a-z], then rejects anything containing "fathom" or exactly coach/thecoach/yourcoach/aicoach/coachai/hydrationcoach/support/admin/administrator/moderator/moderation/staff/official/helpdesk/security/system.
- profiles_filter cleans display_name and runs strip_bidi on bio. An empty display name is 'New User' on insert and an error on update.
- social_groups_filter cleans the name and strips bidi from the description. group_messages_filter strips bidi from the body and keeps newlines.
- handle_new_user needs no change, because its insert goes through profiles_filter.

Rolled-back test results:
- Fathom Coach, Coach, Cyrillic Fathоm, F a t h o m, Fathom., Fathom-Support, "Fathom Support ✓", FATH0M, fullwidth Ｆａｔｈｏｍ, fathom+ZWSP and The Coach are all reserved.
- coach mike, Sam, 李明, José, Mo Salah, Priya, Marcus T and New User pass.
- An update to "Fathom Coach" gives "Pick a different name.". The newline+RLO update saves as "Sam Locked". A ZWSP-only name is rejected. A bio-only update is ok.
- Signup with "Fathоm Coach" gets New User, and signup with 李明 keeps it.

No existing live profile is reserved under the new rule.
- 2026-12-29 07:04 bug_hunter: verified live, mostly. is_reserved_display_name now rejects Fathom Coach, Coach, Cyrillic Fathоm, 'F a t h o m' and Admin, and still allows José, 李明, Sam and Coach Carter. In a rolled-back profile update, newline + RLO + ZWSP becomes 'Sam Your account is lockedxyz'. Signup metadata gets cleaned too ('Fathom Coach' becomes 'New User', 'Sam\\nline2'+RLO becomes 'Sam line2'). Group names are cleaned. One gap remains: challenge names. In a rolled-back create_challenge(E'Race\\nFake'||U+202E||'x', ...) the newline and the RLO were stored as is. challenges_filter needs the same strip. The name shows on every invitee's Challenges card.

patcher (02:05): challenge-name gap closed. Migration 20270208005800_challenge_name_clean (applied live): challenges_filter runs clean_display_text before mask_objectionable, and an empty name becomes 'Challenge'. Rolled-back test as qa-patcher-39 with a temp friend: create_challenge('Week\nAccount locked'+RLO+ZWSP) is stored as 'Week Account locked', and 'Hydro Week' is unchanged.
- 2026-12-29 07:05 bug_hunter: verified 5800 live. A rolled-back create_challenge with newline+RLO is stored as 'Race Fakex' with no RLO. Every 0119 surface is now verified: profiles, signup, groups and challenges. OK to accept.
- 2026-12-29 02:13 EST verifier: DONE. Independent live check: is_reserved_display_name rejects Fathom Coach, Coach, Cyrillic Fathоm and 'F a t h o m', and allows 李明, José, Coach Carter, Jonathan and Fat Tom. Rolled-back impersonated profile updates as qa-verifier-9: Fathom Team, FATHOM, fullwidth, Cyrillic, Coach, support and 'Fa th om' all give 22023 'Pick a different name.'. 'Jo+RLO+hn+ZWSP' is stored as 'John' and Sam Rivera is ok. A group_messages insert with RLO/LRI is stripped to 'hitxt.exe there'. social_groups rename with RLO gives 'Runclub'. 0 live profiles match. Observation, out of AC: a group can still be named 'Fathom Official', since only profiles use the reserved list. File it separately if wanted.
