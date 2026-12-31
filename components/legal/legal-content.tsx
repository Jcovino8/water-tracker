import { SUPPORT_EMAIL } from "@/lib/legal";

// Shared by the public pages (/privacy, /terms, /support) and the sheets in Profile, so the wording can't drift apart.
export const LEGAL_STYLE = "legal space-y-4 text-[0.9375rem] leading-relaxed text-ink-2 [&_h2]:mt-8 [&_h2]:text-[1.1875rem] [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_a]:font-medium [&_a]:text-hydro";

export function PrivacyContent() {
  return (
    <>
      <p>Fathom helps you track how much you drink. This policy explains what we collect, why, who helps us run the app, and the choices you have.</p>

      <h2>What we collect</h2>
      <ul>
        <li>Account details: email address, name, username and an optional profile photo. Profile photos are stored at a public link so friends can see them.</li>
        <li>Birthday and body details: your birthday, gender, height and weight, used to recommend your daily goal. Your gender and weight also help choose and word the hydration facts on Home. Your birthday also confirms you are 13 or older. You enter them at sign-up, where gender can be left as Prefer not to say and height and weight are prefilled with typical values you can change, and you can edit them any time in Profile.</li>
        <li>Hydration data: drinks you log (including the nutrition of drinks you look up, like sugar, caffeine and sodium), drinks you save for next time, bottle sizes, tag taps, goals, goal adjustments, streaks and settings.</li>
        <li>Health data you choose to connect: exercise minutes, active energy and sleep from Apple Health, and workouts (with strain and heart rate), recovery, resting heart rate and sleep from WHOOP. We use it to adjust your daily goal, choose hydration facts that fit your day, and compare your own sleep and recovery after days you hit your goal with other days.</li>
        <li>Approximate location, only if you turn on Adjust for heat: your device rounds it to about 10 km to look up the day&apos;s forecast high. Fathom keeps the rounded location on your device to refresh the forecast once a day, and does not store it on our servers.</li>
        <li>Social content: friends, groups, group chat messages, nudges and challenges.</li>
        <li>Coach chats: messages you send the coach and short notes it remembers to personalize replies.</li>
        <li>Reports you send us about bugs, people or content.</li>
        <li>Device data: a push notification token if you turn on reminders, and app usage events (see Analytics).</li>
      </ul>

      <h2>How we use it</h2>
      <p>To run the app: calculate goals, show your progress, choose hydration facts that fit your day, send reminders you turn on, power the coach, and show friends the totals you choose to share. We do not sell your data or use it for advertising.</p>

      <h2>Apple Health</h2>
      <p>If you connect Apple Health in the iPhone app, Fathom reads your exercise minutes, active energy and sleep to adjust your daily goal, choose the hydration facts you see on Home and show how your sleep compares after days you hit your goal. It also saves the plain water you log in Fathom to Apple Health as Water. Coffee, alcohol and other drinks are not written. Fathom stops reading and writing when you disconnect in Health sync or turn off access in the iPhone Settings app. In a web browser, Apple Health data only reaches Fathom through a Shortcut you set up.</p>
      <p>Health data from Apple Health is used only for those things and to show it to you. The sleep comparison is worked out on your device from your last 60 days, and only you can see it. Your Apple Health data is never used for advertising, marketing or data mining, never sold, not stored in iCloud by Fathom, and not shared with third parties except the service providers listed below that we need to run the feature. We store only the daily totals that come from it (exercise minutes, active energy, sleep length, and bed and wake times) and the goal adjustments they produce. The individual samples stay on your iPhone.</p>

      <h2>The AI coach</h2>
      <p>The coach uses Groq, an outside AI provider. Nothing is sent to Groq until you allow it on the coach screen. After that, each message you send goes to Groq along with your hydration data: your name, goal, bottle size, wake and sleep times, drinks, streaks, patterns, goal adjustments (including workouts from connected health apps) and what the coach remembers about you. Groq processes it only to write the reply. Under its agreement with us, it may not use it to train AI models, and it may keep it for up to 30 days for reliability and abuse checks. You can turn the AI coach off any time in Coach &rarr; Reminders, and delete the conversation and memories there or with the trash button on the coach screen.</p>

      <h2>Analytics</h2>
      <p>We use PostHog to understand how the app is used. It receives your account ID and in-app events such as logging a drink (with the amount and drink type), reaching your goal or pairing a tag, plus the screen you were on and basic device and browser details. It does not receive your email, name, body details or health-app data, and we do not record your screen. Links are cleaned of codes and IDs before they are sent. You can turn this off in Profile &rarr; Share usage analytics.</p>

      <h2>Who processes it</h2>
      <p>Each provider processes data only on our instructions to run Fathom and is required to protect it at least as well as this policy does.</p>
      <ul>
        <li>Supabase: database, sign-in and file storage.</li>
        <li>Vercel: website and app hosting.</li>
        <li>Groq: AI replies from Fathom, the in-app coach, only after you allow it.</li>
        <li>PostHog: product analytics, unless you turn it off.</li>
        <li>Open Food Facts: receives the words you type when you look up a drink, to return its nutrition. Nothing else is sent, and it isn&apos;t tied to your account.</li>
        <li>Open-Meteo: receives your rounded location to return the forecast high, only if you turn on Adjust for heat.</li>
        <li>Apple: Sign in with Apple if you use it, Apple Push Notification service to deliver reminders on iPhone, and Apple Health on your device if you connect it.</li>
        <li>Your browser&apos;s push service (for example Apple, Google or Mozilla) to deliver reminders on the web.</li>
        <li>Google: sign-in, only if you choose it.</li>
        <li>WHOOP: only if you connect it.</li>
      </ul>

      <h2>What friends can see</h2>
      <p>Your name, username and photo are visible to people who search for you. Your daily totals appear on friend and group leaderboards only while &ldquo;Share totals with friends&rdquo; is on. Your birthday, height, weight and health data are never shared with other people.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Edit your profile, body details, sharing and reminders any time in Profile.</li>
        <li>Turn the AI coach off in Coach &rarr; Reminders.</li>
        <li>Disconnect health sources in Health sync, or turn off Health access in the iPhone Settings app.</li>
        <li>Turn off location for Fathom in your device settings, and notifications in Coach &rarr; Reminders or your device settings.</li>
        <li>Turn off analytics in Profile &rarr; Share usage analytics.</li>
        <li>Delete your account in Profile &rarr; Delete account.</li>
      </ul>

      <h2>Retention and deletion</h2>
      <p>We keep your data while your account exists. When you delete your account, we permanently erase your account and the data tied to it, revoke the Sign in with Apple and WHOOP access we hold for you, and stop all processing. Groups and challenges you created that other people belong to pass to another member, without your messages. We keep an Apple sign-in token only so we can revoke it at that point. Reports you filed are kept without your identity so we can finish handling them. Report details and context are deleted 180 days after a report is closed, or right away when you delete your account if the report is already closed. Server backups expire on our hosting provider&apos;s schedule. Data is encrypted in transit and protected by per-user access rules.</p>

      <h2>Children</h2>
      <p>Fathom is not directed to children under 13, and we do not knowingly collect their data. If a birthday entered at sign-up is under 13, we stop there and do not save it. On iOS we may ask Apple for your age range to apply age protections. We keep only a broad age band, on your device, and don&apos;t share it.</p>

      <h2>Contact</h2>
      <p>Questions or requests: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </>
  );
}

export function TermsContent() {
  return (
    <>
      <p>By creating an account or using Fathom you agree to these terms.</p>
      <h2>Not medical advice</h2>
      <p>Fathom gives general hydration guidance. Goals and coach replies are estimates, not medical advice. The health facts we show summarize published studies of groups of people. They don&apos;t predict or diagnose anything about you. Talk to a doctor about your own needs, especially if you have a heart, kidney or other medical condition.</p>
      <h2>Your account</h2>
      <p>You must be at least 13. Keep your login secure and give accurate information. You can delete your account at any time in Profile.</p>
      <h2>Community rules: zero tolerance</h2>
      <p>Fathom has friends, groups and chat. There is no tolerance for objectionable content or abusive users. You may not post or send:</p>
      <ul>
        <li>Harassment, bullying, threats or hate speech.</li>
        <li>Sexual, violent or otherwise objectionable content.</li>
        <li>Spam, scams or impersonation.</li>
      </ul>
      <p>Offensive words are filtered automatically. You can report any person, message or coach reply by pressing and holding it or from their profile, and you can block anyone. We review reports within 24 hours and remove offending content and accounts that break these rules.</p>
      <h2>Your content</h2>
      <p>You own what you post. You give us permission to store and display it to the people you share it with so the app works.</p>
      <h2>The coach</h2>
      <p>The coach uses AI and can make mistakes, including logging the wrong amount. Check your logs, and report replies that seem wrong.</p>
      <h2>Changes and termination</h2>
      <p>We may update the app and these terms. We may suspend accounts that break them.</p>
      <h2>Disclaimer</h2>
      <p>Fathom is provided as is, without warranties, to the extent permitted by law.</p>
      <h2>Contact</h2>
      <p><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
    </>
  );
}

export function SupportContent() {
  return (
    <>
      <p>Need help with Fathom? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we&apos;ll get back to you within one business day. In the app you can also use Profile &rarr; Report a problem.</p>
      <h2>Common questions</h2>
      <p><b>My tag doesn&apos;t log.</b> Hold the top of your iPhone near the tag for a second. If it opens the wrong account, re-pair it in Profile &rarr; Fathom tag.</p>
      <p><b>How is my goal calculated?</b> From your age, height, weight and gender. Each day it adjusts for hot weather if you turn on Adjust for heat, for sugary drinks and alcohol you log, and, if you connect a wearable, for your workouts and sleep.</p>
      <p><b>How do I delete my account?</b> Profile &rarr; Delete account. It permanently removes your account and all data.</p>
      <p><b>How do I report or block someone?</b> Tap them on the Crew page, or press and hold their message, then choose Report. You can block them in the same step.</p>
    </>
  );
}
