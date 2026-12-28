import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of Use · Fathom" };

export default function Terms() {
  return (
    <LegalPage title="Terms of Use" updated={LEGAL_UPDATED}>
      <p>By creating an account or using Fathom you agree to these terms.</p>
      <h2>Not medical advice</h2>
      <p>Fathom gives general hydration guidance. Goals and coach replies are estimates, not medical advice. Talk to a doctor about your own needs, especially if you have a heart, kidney or other medical condition.</p>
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
    </LegalPage>
  );
}
