import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Policy · Fathom" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy" updated={LEGAL_UPDATED}>
      <p>Fathom helps you track how much you drink. This policy explains what we collect, why, and the choices you have.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account details: email address, name, username and an optional profile photo.</li>
        <li>Body details you enter: gender, height and weight, used only to recommend your daily goal.</li>
        <li>Hydration data: drinks you log, bottle sizes, tag taps, goals, streaks and settings.</li>
        <li>Health data you choose to connect (WHOOP, or Apple Health via Shortcut): workouts, exercise minutes, active energy and sleep, used to adjust your daily goal.</li>
        <li>Approximate location, only if you allow it, to check local temperature for heat adjustments. It is not stored.</li>
        <li>Social content: friends, groups, group chat messages and nudges.</li>
        <li>Coach chats: messages you send the coach and short notes it remembers to personalize replies.</li>
        <li>Device data: a push notification token if you enable reminders, and basic app usage events to improve the product.</li>
      </ul>
      <h2>How we use it</h2>
      <p>To run the app: calculate goals, show your progress, send reminders you turn on, power the coach, and show friends the totals you choose to share. We do not sell your data or use it for advertising, and health data is never used for marketing.</p>
      <h2>Who processes it</h2>
      <ul>
        <li>Supabase (database, sign-in and file storage).</li>
        <li>Vercel (hosting).</li>
        <li>Groq (AI model provider for the coach). Coach messages are sent to generate replies and are not used to train models.</li>
        <li>PostHog (product analytics).</li>
        <li>WHOOP, only if you connect it.</li>
        <li>Apple or Google, only if you choose to sign in with them.</li>
      </ul>
      <h2>What friends can see</h2>
      <p>Your name, username and photo are visible to people who search for you. Your daily totals appear on friend and group leaderboards only while &ldquo;Share totals with friends&rdquo; is on. Height, weight and health data are never shared.</p>
      <h2>Your choices</h2>
      <ul>
        <li>Edit your profile, sharing and reminders any time in Profile.</li>
        <li>Disconnect health sources in Health sync.</li>
        <li>Delete your account in Profile &rarr; Delete account. This permanently erases your account and all associated data.</li>
      </ul>
      <h2>Retention and security</h2>
      <p>We keep your data while your account exists and delete it when you delete your account. Data is encrypted in transit and protected by per-user access rules.</p>
      <h2>Children</h2>
      <p>Fathom is not directed to children under 13, and we do not knowingly collect their data.</p>
      <h2>Contact</h2>
      <p>Questions or requests: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
