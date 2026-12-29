import type { Metadata } from "next";
import { Anton, Bricolage_Grotesque } from "next/font/google";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["400", "600", "700", "800"],
});

const hype = Anton({ subsets: ["latin"], variable: "--font-hype", weight: "400" });

export const metadata: Metadata = {
  title: "Welcome to Fathom",
  description: "Sip. Tap. Track. The easiest way to actually drink enough water.",
};

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ${hype.variable} contents`}>{children}</div>;
}
