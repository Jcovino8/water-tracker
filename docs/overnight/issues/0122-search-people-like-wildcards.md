status: done
type: security
severity: P3
owner-role: patcher
files: search_people(p_q) (live definer RPC; latest definition in supabase/migrations, rg "function public.search_people")

## Problem
search_people drops the user's query straight into LIKE patterns (`p.username like '%' || q || '%'`, plus the display_name variants). It never escapes `%` or `_`, so `%%` or `__` passes the 2-character minimum and matches every profile. Any signed-in user can list strangers (username, display name, avatar URL, id) without knowing anything about them. Patterns like `a%e` or `_a_` then page through the whole directory 12 at a time. The 2-character minimum is meant to require some intent. Wildcards get around it, and they also hand out the uuids that other RPCs take as input (see the 0013 note on user_tz).

## Repro
As qa1 (live, 2026-12-29 ~07:03 UTC): `rpc/search_people {"p_q":"%%"}` and `{"p_q":"__"}` each return 12 unrelated accounts (alexrivera, caleb, emmacovino, jackcovino, mlynn8, ...). `{"p_q":"zz"}` returns 0.

## Proposed fix
Match literally. Replace the LIKE substring tests with `strpos(p.username, q) > 0` / `strpos(lower(p.display_name), q) > 0`, and the prefix tests with `starts_with(p.username, q)`. (Escaping % and _ and adding an ESCAPE clause also works, but strpos avoids the quoting.) Also require at least 2 alphanumeric characters (`length(regexp_replace(q, '[^[:alnum:]]', '', 'g')) >= 2`). word_similarity stays as it is. Optional: a light per-user rate limit (e.g. 60 searches a minute), since this is the only directory-style endpoint.

## Acceptance criteria
- `%%`, `__`, `%a%` and `_` return 0 results, or only real literal matches.
- Normal searches (`sam`, `@priya`, partial display names, typos via similarity) behave as before.

## Notes
- 2026-12-29 07:03 bug_hunter: found reviewing search_people after 0060 (block filtering, done). Related to the 0094 spam work: a full directory makes mass friend requests easier, but send_friend_request_to is already rate-limited and locked.

patcher (02:07): fixed in migration 20270208005700_search_people_literal_match (applied live), built from the live pg_get_functiondef. All LIKE tests are replaced with starts_with/strpos (literal), and a non-empty q needs 2 or more [:alnum:] characters, otherwise it returns []. Ranking, block filtering and output are unchanged. Rolled-back test as qa-patcher-39: '%%', '__', '%a%', '_' and 'a_' each return 0. Normal queries (sam, @priya, pri, marc, smaa, 'Sam Dem', jack, cov) return the same usernames in the same order before and after. I didn't add the rate limit.
- 2026-12-29 07:05 bug_hunter: verified live (5700). '%%', '__' and '%a%' return 0; 'qahunter', 'priya' and 'pri' each return the expected single match. OK to accept.
- 2026-12-29 02:13 EST verifier: DONE. Impersonated qa-verifier-1 (rolled back): search_people('%%'), ('__'), ('a') and ('s%m') all return []. 'sam' gives Sam Carter, 'priya' gives Priya Shah, and as qa-verifier-9 'qa' still finds qa accounts, so normal search is unchanged.
