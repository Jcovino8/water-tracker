"use client";

import { useEffect } from "react";
import { initNative, isNative, useIsNative } from "@/lib/native";

/** Runs native setup inside the iOS app and marks <html> so CSS can adapt. No-op on the web. */
export function NativeInit() {
  const native = useIsNative();
  useEffect(() => {
    if (!isNative()) return;
    document.documentElement.dataset.native = "ios";
    void initNative();
  }, []);
  if (!native) return null;
  // Soft scrim behind the status bar so the clock and battery stay legible over scrolled content.
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[calc(env(safe-area-inset-top)+10px)]"
      style={{ background: "linear-gradient(to bottom, rgba(243,239,248,0.92) 0%, rgba(243,239,248,0.75) 70%, rgba(243,239,248,0) 100%)" }}
    />
  );
}
