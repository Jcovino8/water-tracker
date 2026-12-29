import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { TermsContent } from "@/components/legal/legal-content";
import { LEGAL_UPDATED } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms of Use · Fathom" };

export default function Terms() {
  return <LegalPage title="Terms of Use" updated={LEGAL_UPDATED}><TermsContent /></LegalPage>;
}
