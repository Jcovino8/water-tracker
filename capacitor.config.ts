import type { CapacitorConfig } from "@capacitor/cli";

// Native iOS shell. Loads the live app and exposes native features (haptics, push, NFC, HealthKit,
// Sign in with Apple, share) through Capacitor plugins. native-shell/ is the offline fallback.
const config: CapacitorConfig = {
  appId: "com.fathom.hydration",
  appName: "Fathom",
  webDir: "native-shell",
  server: {
    url: process.env.CAP_SERVER_URL || "https://water-tracker-blush.vercel.app",
    cleartext: (process.env.CAP_SERVER_URL || "").startsWith("http:"),
    errorPath: "index.html",
    allowNavigation: ["water-tracker-blush.vercel.app", "*.supabase.co", "localhost"],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#f3eff8",
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};
export default config;
