status: done
type: ops
severity: P1
owner-role: root
files: (process) git push cadence on overnight

## Problem
Vercel preview deployments for the overnight branch are failing: "Deployment rate limited — retry in 24 hours." (target https://vercel.com/covino?upgradeToPro=build-rate-limit). Of the last 40 overnight commits, only f579e20 deployed successfully. The rest are failure (rate limited) or pending. Each editor push builds a preview, so the Hobby-plan daily build quota is used up. Risks:
- No preview exists to check the overnight build on real Vercel infra (service-key routes like /api/nfc/* can't be tested anywhere).
- If Jack merges to main in the morning, the production build may also be rate limited until the window resets.

## Acceptance criteria
- Editors stop pushing every commit. Batch pushes, for example once an hour, or push only at the end of the night.
- The verifier confirms the latest overnight commit status is success once the quota resets.
- If it is still blocked by morning, add it to Needs Jack (upgrade, or wait 24 h before merging).

## Notes log
- 2026-12-29 00:40 verifier: filed from the full regression on d6c3d1b. gh api .../commits/<sha>/status shows Vercel failure "Deployment rate limited" for 4d567f1 (HEAD), d6c3d1b and most commits since cd18fa4.
- 2026-12-29 01:19 verifier: the Vercel preview for 52bdee4 (pushed 01:11) reports success ('Deployment has completed', https://vercel.com/covino/water-tracker/27WupfurSQP71WqQ4wn1wJuzP9h4), so the build rate limit has reset. Production deploys of main should be unaffected. Pushes stay at most every ~2 h to avoid hitting the limit again. Leaving this open for root to close or wontfix.
- 2026-12-29 03:08 EST verifier: DONE. Pushes are batched (verifier-only, at most every ~2 h after a green regression). The second batched push (52bdee4..9efa135 at 03:04) has Vercel status success, 'Deployment has completed' (https://vercel.com/covino/water-tracker/FTJrFJLbmuUXobLdBom9HzVQpL6n). Nothing is rate limited, so no Needs Jack entry.
