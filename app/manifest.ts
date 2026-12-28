import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Fathom",
    short_name: "Fathom",
    description: "Sip. Tap. Track. Hydration you'll actually keep up with.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f5f2f9",
    theme_color: "#f5f2f9",
    categories: ["health", "fitness", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Log my bottle", short_name: "My bottle", url: "/quick?oz=bottle", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Log 8 oz", short_name: "8 oz", url: "/quick?oz=8", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Custom amount", url: "/manual-log", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
