import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { SupportContent } from "@/components/legal/legal-content";

export const metadata: Metadata = { title: "Support · Fathom" };

export default function Support() {
  return <LegalPage title="Support"><SupportContent /></LegalPage>;
}
