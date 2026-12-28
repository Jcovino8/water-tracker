# Tally design audit

Reviewed every screen at iPhone size (390 × 844) while signed in with sample data. The reference point is the current WHOOP app: near-black canvas, one hero metric per screen shown as a dial, tight condensed numerals, all-caps micro labels, color that carries meaning (green / yellow / red), and a persistent bottom tab bar.

## App-wide issues

| # | Issue | Why it's subpar | Fix |
|---|---|---|---|
| 1 | Navigation is a pill bar of 4 text tabs at the top, and it wraps ("Manual / Log") and overflows the screen width on every page | Breaks on the most common phone width, eats the top of every screen, and Social isn't in it at all | Fixed bottom tab bar with icons: Home, Trends, Log (raised center button), Crew, Profile. Safe-area aware |
| 2 | Horizontal overflow: pages are wider than the viewport (white strip on the right in every screenshot) | Feels broken; the page scrolls sideways | Single mobile-first container, `overflow-x: clip`, no fixed-width rows |
| 3 | Everything is a card inside a card, with an eyebrow, title and paragraph in each | Visual noise; every block shouts equally, so nothing is the hero | Flat sections on a black canvas, one hero per screen, cards only for grouped data |
| 4 | Explanatory copy everywhere ("Keep your identity details current so the rest of the app feels personalized") | Reads like a prototype; premium apps let data speak | Remove filler. Labels are 1–3 words; sentences only for insight or empty states |
| 5 | Typography: system Arial, default weights, no numeric style | Numbers, the core of the product, look like body text | Inter for UI, Barlow Condensed for metrics and caps labels, tabular numerals |
| 6 | Color: cyan for every button, chip, eyebrow and active state | Color has no meaning | Cyan = hydration. Green / amber / red = pace status. White = primary action. Everything else is grayscale |
| 7 | Buttons in four different shapes and sizes, some "Delete" buttons inline next to every row | Inconsistent and destructive actions too easy | One button system (primary, secondary, ghost, destructive). Destructive actions behind a confirm sheet |
| 8 | No loading or empty-state design (blank flashes, "No leaderboard data yet.") | Feels unfinished | Skeletons that match the layout, and empty states with a single clear action |
| 9 | Raw floating-point bugs on screen: "1689.6000000000004 lifetime oz" | Instantly erodes trust | One formatter for ounces / gallons used everywhere |
| 10 | Each page fetches the user's entire history and recomputes stats in the browser | Slow, and gets slower every day of use | Database functions return ready-made daily totals, streaks and records |

## Screen by screen

### Log in / sign up
- Generic card-in-card form, the brand is a tiny label. Fix: full-bleed black, large wordmark, single-column form, inline validation, show/hide password, segmented Log in / Sign up control.
- Sign-up asks for height and weight with no reason given. Fix: explain it powers a recommended goal, and show the recommendation (half your body weight in ounces as a starting point).
- Auth callback and reset-password pages use a light theme that doesn't match. Fix: same dark system.

### Dashboard
- The hero ("45 OZ") is a plain number with a thin progress bar, and "83 oz remaining" is repeated twice in the same card. Fix: a large dial (WHOOP recovery-style) showing oz / goal, with a pace marker on the ring.
- "Hydration pace" is hidden in an accordion and says "WAY BEHIND PACE" in a yellow pill. Fix: a pace tile colored by status plus a 4-checkpoint "Today's plan" timeline that checks off as you go.
- Weekly stats, 7-day snapshot chart, hydration insight and tracker settings are all on the home screen, making it 2,300 px tall. Fix: home shows today only; history moves to a dedicated Trends tab. Settings move to Profile.
- No way to log from home. Fix: one-tap "+25 oz" (your bottle) and "+8 oz" quick actions, plus the center Log tab.
- Today's log has a red Delete button on every row. Fix: tap a row to open a sheet with Delete.

### Manual log
- Bottle size shown twice ("Your bottle: 25 oz" and "25 oz · My bottle"), stepper buttons are small, the favorite button floats disconnected. Fix: big centered amount, large stepper, preset chips, drink type (Water / With electrolytes), favorites as a horizontal row, sticky full-width Log button.

### Achievements
- Long vertical list of identical locked cards with 0% bars; the header has the float bug; "Edit profile" button lives here for no reason. Fix: badge grid with progress rings, unlocked badges in color, locked ones dimmed with progress, a summary dial on top (3 / 10).

### Social
- Seven stacked forms and empty cards; "Live status: Live" means nothing. Also functionally broken: database rules block reading other people's profiles, so username lookup and the leaderboard can never return anyone. Fix: leaderboard first (Today / 7D / 30D), friends and groups as segments, add friend and create / join group in bottom sheets. Backed by new secure database functions.

### Profile
- "Account overview" repeats the name and username already shown above; bottle setup and sign out are big cards. Fix: compact header with a 3-stat strip, then an iOS-style settings list: Goal & schedule, Bottles & tags, Achievements, Edit profile, Privacy, Sign out.

### Bottle setup / tap confirmation
- Functional but stylistically separate. Fix: apply the same system; the tap confirmation becomes a full-screen success state with the new total and the ring.

## Design system

- **Canvas:** `#000` background, surfaces `#101214` / `#16191C`, hairlines `rgba(255,255,255,0.08)`.
- **Type:** Inter 400–700 for UI. Barlow Condensed 600–700 for numbers and all-caps labels with 0.08em tracking.
- **Color:** hydration `#2FD3F0`; on pace `#22E07A`; slightly behind `#FFC83D`; behind `#FF5A5F`; text `#FFFFFF` / `#9BA3AB` / `#5C646C`.
- **Radius:** 20 px cards, 14 px controls, full pills for chips.
- **Motion:** 150–250 ms ease-out; rings animate on load; haptics on log.
- **Layout:** 20 px gutters, 12 px between tiles, max width 480 px centered on larger screens, bottom tab bar 64 px plus safe area.
