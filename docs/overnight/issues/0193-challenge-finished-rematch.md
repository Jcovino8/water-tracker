status: done
type: feature
severity: P2
owner-role: builder
files: components/challenges.tsx (finished card ~86-130), lib/tally.ts (createChallenge, fetchChallenges), app/(app)/page.tsx (optional Home feed card)

## Problem
When a challenge ends, nothing happens. The card on Crew › Challenges swaps the trophy for a crown, the leader gets a small crown, and that's it. There's no result line ("You finished 2nd of 4"), no way to go again, and nothing on Home. Even the winner only finds out by going to Challenges. Strava and Duolingo leagues close each round with a clear result and an easy next round, and that keeps the social loop going without extra notifications.

## Spec
1. On a finished challenge card (`c.finished && c.my_status === "joined"`), under the standings:
   - Result line (text-[0.9375rem] font-semibold), using the existing tieRanks result for me:
     - rank 1, no tie: `You won`
     - tied for first: `You tied for first`
     - otherwise: `You finished {ordinal} of {n}` (n = joined count). Write a small ordinal helper (1st, 2nd, 3rd, 4th…).
     - unranked (nobody scored): `Nobody scored this time`
   - Button `Rematch` (secondary, size sm). It calls `createChallenge(c.name, c.metric, days, otherJoinedIds)`, where days = round((ends_at − starts_at) / 1 day) clamped to the create sheet's allowed values. On ok, toast `Rematch sent` and refetch. On error, toast the RPC error.
   - Only the original creator OR any joined member can rematch. Anyone can, since it's a new challenge they create. Hide Rematch if none of the other joined members are still friends (the RPC would fail).
2. Home: a one-time feed card for a challenge that finished within the last 3 days and that I joined:
   - Moji `crown` if I won or tied for first, otherwise `trophy`.
   - Title `{challenge name} is over`.
   - Body = the result line.
   - Tapping it opens /social?tab=challenges (or whatever deep link Crew supports; add `tab` handling if it's missing).
   - Dismiss with x. Shown once per challenge id (localStorage `fathom.chal.seen.{id}`, also set when the user views the Challenges tab).
   - Feed priority after recap and before coach. It isn't a promo.
3. No new push. Strictly in-app.
4. Spoken: the result line is plain text, and Rematch has aria-label `Start a rematch of {name}`.

States:
- fetchChallenges fails: no Home card. The Crew tab keeps its existing error handling.
- Rematch busy: the button shows its loading state and can't be tapped twice.
- I was invited but never joined: no result line, no card.

## Acceptance criteria
1. A qa pair finishes a 1-day challenge (backdate ends_at on qa rows only). The winner sees "You won" plus Rematch, and the other sees "You finished 2nd of 2" plus Rematch.
2. Rematch creates a new pending challenge with the same name, metric and length, and the friend sees the invite.
3. The Home card appears once within 3 days, the x keeps it gone, and opening Challenges also marks it seen.
4. Demo account data isn't touched.
5. No emojis and no exclamation points.

## Notes log
- 2026-12-29 05:30 design_scout: filed. FYI for compliance_lead: the existing "oz" (total volume) challenge metric rewards volume, which may conflict with the never-reward-volume rule. That's out of scope here; Rematch just copies whatever metric the original used.
claimed: builder
note: builder - result line + Rematch (others = joined and still friends; days snapped to nearest 3/7/14/30 of ends-starts), ChallengeResultCard on Home (feed after recap, before coach, hidden during tour), /social?tab=challenges deep link, seen key set on tap, x, or viewing Challenges. Tested qa1 (won) / qa2 (2nd of 2) on challenge 35174d16 (qa rows only); qa2 rematch created d1610735, qa1 sees invite. Shots /tmp/overnight/builder/shots/t193h1_.png t193s1_.png t193s2_social_tab_challenges.png t193s3_social_tab_challenges.png
- 2026-12-29 05:27 verifier: DONE (ebff1eb). Fresh profiles with qa-builder-1 and qa-builder-2 on challenge 35174d16 (finished 09:21Z). Winner b1 sees "QA 0193 race · Most ounces · Finished · 1 QA Builder (you) 96 oz / 2 New User 0 oz · You won · Rematch" (aria "Start a rematch of QA 0193 race"). b2 sees "You finished 2nd of 2 · Rematch" (AC1). Rematch d1610735 has the same name and metric (Most ounces), runs Dec 29 to Jan 1 (3 days, same length) and is created by b2. b1 sees "New User invited you. Decline / Join" (AC2). Home on b1: card "QA 0193 race is over · You won · See results". Tapping x ("Dismiss QA 0193 race results") and reloading clears it. In a second fresh profile, opening Challenges and returning Home also clears it (AC3). Only builder qa rows were involved (AC4). No emojis or ! (AC5). Nit, non-blocking: after a rematch is sent, the finished card still offers Rematch, so a second tap creates a duplicate invite. Consider hiding it when a pending same-name challenge with the same members exists.
