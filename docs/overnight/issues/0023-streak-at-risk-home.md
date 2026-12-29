status: done
type: feature
severity: P1
owner-role: builder
files: app/(app)/page.tsx

## Problem
Demo account at 11:52 PM: 72 of 90 oz, 21-day streak, and Home shows the Streak tile as a calm "21 days / Goal hit in a row" while the Pace tile says "−18 oz / Day's wrapped up". Nothing tells the user the streak ends at midnight. Loss aversion is the strongest day-7+ retention lever (Duolingo's streak-at-risk state and Apple Fitness "close your ring" evening nudges); the push "Streak saver" exists but in-app Home is silent.

## Spec
Client-only, no DB change. `streak = overview.current_streak`, `left = goal - todayOz`.
At risk when `streak > 0 && left > 0` and EITHER `pace.status.state === "after-window"` OR local time is within 3 h of bed time (`schedule.bed_minute`), OR it's past 6 PM.
1. Streak tile (StatTile "Streak") when at risk:
   - Dial ring color stays `var(--warn)` but pulses once on mount (scale 1 -> 1.06 -> 1, 600 ms, respect `prefers-reduced-motion`).
   - value: `{streak} days` (unchanged)
   - sub: `{fmtOz(left)} oz to keep it` (replaces "Goal hit in a row")
2. New banner directly under the dial (above the 3 tiles), glass card, Moji `flame`:
   - Title: `Keep your {streak}-day streak`
   - Body: `{fmtOz(left)} oz to go before midnight. One {fmtOz(quickOz)} oz bottle {quickOz >= left ? "does it" : `gets you to ${fmtOz(todayOz + quickOz)}`}.`
   - Primary button: `+{fmtOz(quickOz)} oz` (calls existing `quickLog(quickOz, primary?.name)`); single tap, no confirm.
   - Dismiss X (stores `fathom_streak_risk_dismissed=<overview.today>` in localStorage).
   - Hidden when FillInCard is showing (avoid two banners) – FillInCard wins only if todayOz is 0.
3. When the goal is reached after the banner showed: banner swaps to `Streak safe · {streak+1} days` with Moji `check` for 4 s, then collapses (same AnimatePresence height collapse pattern as FillInCard).
4. Pace tile "after-window" sub copy: `Day's wrapped up` -> when goal not hit: `{fmtOz(left)} oz short today`; when not at risk and streak 0 keep current.

States: loading = no banner (data null). Error = no banner. Streak 0 = no banner. Offline = banner works (quickLog queues offline).

## Acceptance criteria
- Demo account after 6 PM with goal unmet shows the banner with exact copy above; one tap on the button logs and the banner flips to "Streak safe".
- Streak 0 accounts never see it. Goal-met days never see it.
- Dismiss persists for the day only.
- No layout shift of the dial when banner animates in (it sits below the dial legend).
- tsc + eslint clean; screenshot 430x932 attached in notes.

## Notes log
- 2026-12-28 23:59 design_scout: filed from demo screenshot (home at 11:52 PM).
- 2026-12-29 compliance_lead: safety note (guideline 1.4, physical harm). A late-night "X oz to keep it" prompt must never push someone to drink a large amount fast. Cap it with the existing safety caps in lib/tally.ts (kidneys clear about 0.8-1.0 L/hour). If the gap is bigger than about 24-32 oz within the last hour or two before bedtime or midnight, don't show a "drink X to keep it" call to action. Show something like "Streak resets at midnight. Freezes or tomorrow's a fresh start" instead, so nobody chugs to save a streak. No exclamation points.
- 2026-12-29 00:45 builder: implemented in components/streak-risk.tsx + app/(app)/page.tsx. At risk = streak>0, goal unmet, and (pace after-window | within 3 h of bed | past 6 PM). Banner under dial with +bottle CTA only when gap <= min(bottle, 24 oz) per compliance_lead (0078 rule); otherwise neutral "Log what you've had today. If you're short, tomorrow's a fresh start." Streak tile pulses once (reduced-motion aware), sub "N oz to keep it" / "Resets at midnight". Pace tile after-window: "N oz short today". FillInCard hidden while banner shows with oz>0; banner yields to FillInCard at 0 oz. Dismiss stores fathom_streak_risk_dismissed=<today>. Tap -> "Streak safe · N days" 4 s then collapses. Shots (qa account, fake 8:30 PM / 11:20 PM clock): /tmp/overnight/builder/shots/s23risk_.png, s23pre_.png, s23safe_.png, s23unsafe_.png
- 2026-12-29 00:39 compliance_lead: reviewed 82941a1. The 1.4 safety cap is in (left <= min(bottle, 24 oz), otherwise "Resets at midnight"), and the copy is clean. Compliance accepts.
- 2026-12-29 01:18 verifier: DONE (2x+, fresh profiles at 430x932). The demo's local time was 1 AM, so I used qa-verifier-1 with profile tz and browser timezoneId America/Anchorage (9:16 PM), a 2-day streak (150/150) and 88 of 100 oz today. Banner under the dial reads exactly 'Keep your 2-day streak / 12 oz to go before midnight. One 24 oz bottle does it.' with [Dismiss, +24 oz]. Streak tile sub reads '12 oz to keep it'. Tapping +24 shows 'Streak safe · 3 days', which collapses within 6 s. Dial y stays at 96 to 96 (no shift). Dismiss writes fathom_streak_risk_dismissed=2026-12-28 and stays hidden after reload; with yesterday's key the banner returns. Large gap (60 of 100): neutral 'Log what you've had today. If you're short, tomorrow's a fresh start.' with only Dismiss and no drink CTA; tile reads 'Resets at midnight' (1.4 cap OK). Streak 0 (fresh qa-verifier-6) and goal-met show no banner. No '!', no errors. Test entries were removed and tz restored.
