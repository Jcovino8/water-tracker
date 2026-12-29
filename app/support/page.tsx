import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { SUPPORT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Support · Fathom" };

export default function Support() {
  return (
    <LegalPage title="Support">
      <p>Need help with Fathom? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we&apos;ll get back to you within one business day. In the app you can also use Profile &rarr; Report a problem.</p>
      <h2>Common questions</h2>
      <p><b>My tag doesn&apos;t log.</b> Hold the top of your iPhone near the tag for a second. If it opens the wrong account, re-pair it in Profile &rarr; Fathom tag.</p>
      <p><b>How is my goal calculated?</b> From your age, height, weight and gender. Each day it adjusts for hot weather if you turn on Adjust for heat, for coffee and alcohol you log, and, if you connect a wearable, for your workouts and sleep.</p>
      <p><b>How do I delete my account?</b> Profile &rarr; Delete account. It permanently removes your account and all data.</p>
      <p><b>How do I report or block someone?</b> Tap them on the Crew page, or press and hold their message, then choose Report. You can block them in the same step.</p>
    </LegalPage>
  );
}
