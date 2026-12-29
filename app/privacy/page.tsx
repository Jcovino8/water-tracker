import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { PrivacyContent } from "@/components/legal/legal-content";
import { LEGAL_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Policy · Fathom" };

export default function Privacy() {
  return <LegalPage title="Privacy Policy" updated={LEGAL_UPDATED}><PrivacyContent /></LegalPage>;
}
