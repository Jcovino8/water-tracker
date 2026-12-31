# App Store Connect metadata draft

Maintained by compliance_lead. Field limits are Apple's: name 30 characters, subtitle 30, keywords 100 bytes (comma-separated, no spaces needed), promotional text 170, description 4000. Copy rules: no exclamation points, no emojis, no medical or treatment claims (guideline 1.4.1), only features that exist in the build (2.3.1), and no other app names or price claims in keywords (2.3.7).

Last checked against the live App Review Guidelines (last updated Oct 16, 2026) on Dec 29, 2026.

## App information

| Field | Value | Notes |
|---|---|---|
| Name | Fathom: Water Tracker (draft) | The owner still has to decide the name. A bare "Fathom" is probably taken: on Dec 29, 2026 the US store already had "Fathom AI Notetaker" (Fathom Video Inc.), "Fathom: AI Notes & Translate", "Fathom: Angler's Journal" and "Fathom: Learn Philosophy". App names must be unique, so plan on a suffix. The home-screen name (CFBundleDisplayName) can stay "Fathom". |
| Subtitle | Tap your bottle, hit your goal | 30 characters |
| Primary category | Health & Fitness | |
| Secondary category | Lifestyle | |
| Bundle ID | com.fathom.hydration | |
| SKU | fathom-ios-1 | |
| Privacy Policy URL | https://water-tracker-blush.vercel.app/privacy | Must stay in sync with the actual data flows (see issue 0017). |
| Support URL | https://water-tracker-blush.vercel.app/support | The page must show a working contact. As of Dec 29, 2026 it shows support@fathomhydration.com, but that domain has no DNS or MX records, so mail bounces. Set NEXT_PUBLIC_SUPPORT_EMAIL to a real inbox before submitting (guideline 1.2 requires published contact info, and 1.5 requires an easy way to reach you). |
| Marketing URL | (none) | |
| Copyright | 2026 <owner legal name or entity> | Fill in at submission. |
| Content rights | Does not contain, show or access third-party content | Headlines and news links lived only in the parked intro video. Revisit if it is unparked. |
| Pricing | Free, no in-app purchases | |
| Availability | United States first (oz units only) | The app shows only US customary units. List other countries later or add metric. |

## Keywords (100 bytes max)

```
hydration,drink,reminder,nfc,tag,habit,intake,streak,coach,health,wearable,friends,log,sip,daily
```

That's 96 bytes (limit 100). Leave out words that are already in the name or subtitle (water, tracker, bottle, goal), since Apple indexes those. Third-party trademarks (WHOOP, Apple Health) are also left out, because 2.3.7 rejects other brands in keywords. The description can name the WHOOP integration.

## Promotional text (170 max)

```
Tap your bottle to log a drink. Your daily goal adapts to workouts, sleep and hot days, and your coach shows when you usually fall behind.
```

## Description (4000 max)

```
Fathom makes drinking enough water effortless. Stick a Fathom tag on your bottle, tap it with your iPhone, and the drink is logged. No typing, no guessing.

TAP TO LOG
Hold your iPhone near the tag on your bottle and Fathom logs one full bottle. No tag? Quick buttons and a manual log work the same way, and you can log coffee, tea, sports drinks and more.

A GOAL THAT ADAPTS
Fathom suggests a daily goal from your body size, then adjusts it for the day: workouts, sauna sessions, short sleep, hot weather, caffeine and alcohol. Connect Apple Health or WHOOP and workouts and sleep are picked up automatically. With Apple Health connected, the plain water you log is saved to Health too.

YOUR PACE, NOT JUST YOUR TOTAL
See where you should be by now and your 7-day average at a glance. Trends show your streak, your best and worst days and the hours you tend to fall behind.

A COACH THAT KNOWS YOUR HABITS
Ask the coach how you're doing, when you usually slip, or tell it what you drank and it logs it for you. The coach uses AI and asks for your permission before you start.

REMINDERS THAT FIT YOUR DAY
Gentle reminders during your waking hours, quiet hours you control, and a nudge when you're behind pace.

STAY ON TRACK WITH FRIENDS
Add friends, start a group with a chat and leaderboards, and nudge each other. Share your totals only if you want to. Block or report anyone, anytime.

PRIVATE BY DESIGN
Your birthday, height, weight and health data are never shared with friends. Health data is never used for advertising. Delete your account and all your data in the app at any time.

Fathom gives general hydration guidance and is not a medical device. Talk to your doctor about your fluid needs, especially if you have a heart or kidney condition, are pregnant, or have been told to limit fluids.

Terms of Use: https://water-tracker-blush.vercel.app/terms
Privacy Policy: https://water-tracker-blush.vercel.app/privacy
```

Wording that has to stay true in the build: "asks for your permission before you start" is true as of 0014 (056fa1f, consent card on first coach open). "Apple Health" sync is native in the iOS build. Sauna, caffeine and alcohol adjustments exist (Health sync → How your goal adapts).

## What's New (version 1.0)

```
First release.
```

## App Review information

- Sign-in required: yes. Username appreview@fathom.app, password FathomReview2026.
- Contact: the owner's name, phone and email (fill in at submission).
- Notes: paste from docs/app-store/REVIEW.md → "Review notes".
- Attachment: none. Optionally attach a short screen recording of a tag tap, since reviewers may not have a tag.

## App Privacy (nutrition label)

Tracking: No. The app does not track users across other companies' apps or websites. No ATT prompt is needed. No ads SDK, no IDFA.

Data collected. Every item below is linked to the user's identity and none is used for tracking:

| Apple category → type | Collected? | Purposes | Where it comes from |
|---|---|---|---|
| Contact Info → Email Address | Yes | App Functionality | Sign-up, Sign in with Apple, Google |
| Contact Info → Name | Yes | App Functionality | Display name |
| Health & Fitness → Health | Yes | App Functionality | Height, weight, sleep from Apple Health or WHOOP, WHOOP recovery and resting heart rate. Sizes the goal, picks the facts on Home and compares sleep and recovery after goal days |
| Health & Fitness → Fitness | Yes | App Functionality, Analytics | Water and drink logs, workouts, exercise minutes, active energy. Analytics because PostHog events carry the drink amount and type (including alcohol) and the goal in oz. Users can turn this off in Profile (0022). |
| Location → Coarse Location | Yes, not linked | App Functionality | Coordinates rounded to about 10 km, sent from the device to Open-Meteo for the day's high temperature when "Adjust for heat" is on. The coordinates are not stored on our servers. We declare this conservatively because the coordinates leave the device. |
| User Content → Photos or Videos | Yes | App Functionality | Profile photo, group photo |
| User Content → Customer Support | Yes | App Functionality | Reports and "Report a problem" |
| User Content → Other User Content | Yes | App Functionality | Group chat messages, coach chats and memories, bio, group names |
| Identifiers → User ID | Yes | App Functionality, Analytics | Supabase account ID, also used as the PostHog distinct ID |
| Identifiers → Device ID | Yes | App Functionality | APNs push token |
| Usage Data → Product Interaction | Yes | Analytics | PostHog events (for example, a drink logged, with amount and type) and screen views |
| Other Data → Other Data Types | Yes | App Functionality | Birthday (goal size and 13+ check) and gender (optional, "Prefer not to say" is available), used to size the goal |
| Diagnostics | No | | PostHog exception capture and session recording are off |
| Financial Info, Contacts, Browsing History, Search History, Sensitive Info, Purchases, Precise Location, Audio, Gameplay, Emails or Text Messages, Advertising Data | No | | |

Drink lookup: search words go straight from the device to Open Food Facts to return nutrition, in real time, with no account info, and Fathom does not store them, so we do not declare Search History. The picked drink's sugar, caffeine and sodium are saved with the log (Health & Fitness → Fitness). Saved drinks stay on the device.

Third-party AI: coach messages and hydration context go to Groq. In App Privacy this counts as part of App Functionality. Guideline 5.1.2(i) also requires disclosure and explicit permission inside the app. Done in 0014: a consent card, coach_settings.ai_consent_at, and a withdraw toggle.

The ios/App/App/PrivacyInfo.xcprivacy file must list the same types (issue 0019).

## Age rating questionnaire (current system: 4+, 9+, 13+, 16+, 18+)

The questionnaire includes the Shared Location and Dating and Relationships items. Every app has to answer those by Jan 12, 2027.

In-App Controls
- Parental Controls: No
- Age Assurance: No

Capabilities
- Unrestricted Web Access: No. The web view is limited to our domain and Supabase, and external links open in the system browser or a Safari view.
- User-Generated Content: Yes (profile photos, group photos, group names, chat)
- Social Media: No. There's no public feed and no likes or shares. Friends are added one by one and groups are joined by invite or code.
- Messaging and Chat: Yes (group chat, nudges)
- Shared Location: No
- Advertising: No

Mature Themes
- Profanity or Crude Humor: None. Filtered in user content.
- Horror/Fear Themes: None
- Alcohol, Tobacco, or Drug Use or References: Infrequent. Users can log alcoholic drinks, which raise the goal. The keg and wine-bottle fun facts were removed in 0035, and "pint glass" is the only drink-glass comparison left. The app does not encourage drinking alcohol (1.4.3).
- Dating and Relationships: No

Medical or Wellness
- Medical or Treatment Information: Infrequent. Apple's definition includes guidance on managing medical conditions, and some of the "why it matters" facts on Home summarize studies of kidney stones, UTIs, constipation, migraine and blood sugar. Each one links its study and states its limits. The app doesn't diagnose or recommend treatment, and the coach is told to refer medical questions to a clinician. Infrequent is a 13+ item, so the expected rating below doesn't change. Frequent would make it 16+.
- Health or Wellness Topics: Yes (hydration goals, workouts, sleep, hydration research)

Sexuality or Nudity: all None
Violence: all None, including Guns or Other Weapons ("Super Soaker" in fun facts is a water toy)

Chance-Based Activities
- Gambling: No
- Simulated Gambling: None
- Contests: Frequent (friend and group leaderboards, challenges are core features)
- Loot Boxes: No

Expected result: 13+, driven by frequent contests, infrequent alcohol references and infrequent medical information. That matches the Terms minimum age of 13. Leave the override at "Not Applicable" and don't choose "Made for Kids".

## Export compliance

Info.plist sets `ITSAppUsesNonExemptEncryption = false`. The app only uses HTTPS/TLS provided by iOS, which is exempt, so no documentation is needed. Answer "No" if App Store Connect asks.

## Screenshots

There are five 6.9-inch shots (1290×2796) in docs/app-store/screenshots/: Today, Trends, Social, Coach, Groups. They're captured from the real app with the demo account. Retaken in 0080 (65a70e7) on the current build at a mid-afternoon demo state. No leaderboard shows above 100%, the group header subtitle is readable, and the coach avatar glyph is fixed. Today and Trends need retaking before submission: the facts box replaced Streak on Home, and Streak replaced "Usual first sip" on Trends. Retake them again if the Home layout, the Crew/Groups boards or the coach screen change visibly. The 6.5-inch size is optional now that 6.9-inch is provided.

Upload these captioned frames, not the raw captures. They're in docs/app-store/screenshots/framed/ (0040, e62e13b), all 1290×2796 with no alpha, in this order: 01-tap, 02-today, 03-coach, 04-crew, 05-trends. Captions: "Tap your bottle. Done.", "Know where you stand", "A coach that knows your day", "Hydrate with your crew", "See your rhythm". Each one matches a real screen, and frame 5 shows "Usual first sip" (0112, c1280f1). Frame 5's subtitle is "Streaks, habits and your dry spells." Frame 1 is the real NFC confirmation screen on the demo account, with the tap request mocked so no entry was written. Frame 3 shows the coach's "General guidance, not medical advice" line. Regenerate with node docs/app-store/frames/render.mjs whenever the raw captures change.
