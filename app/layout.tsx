import type { Metadata, Viewport } from "next";
import { NativeInit } from "@/components/native/native-init";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";

const sans = Inter({ variable: "--font-inter", subsets: ["latin"] });
const numeric = Barlow_Condensed({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Fathom",
  description: "Sip. Tap. Track. Hydration you'll actually keep up with.",
  appleWebApp: { capable: true, title: "Fathom", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#f5f2f9",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${numeric.variable} h-full antialiased`}>
      <body className="min-h-full"><NativeInit />{children}</body>
    </html>
  );
}
