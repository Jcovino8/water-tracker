import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Tally",
    short_name: "Tally",
    description: "Sip. Tap. Track. Hydration you'll actually keep up with.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["health", "fitness", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Log a drink", url: "/manual-log", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Trends", url: "/trends", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
