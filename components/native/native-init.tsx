"use client";

import { useEffect } from "react";
import { initNative, isNative } from "@/lib/native";

/** Runs native setup inside the iOS app and marks <html> so CSS can adapt. No-op on the web. */
export function NativeInit() {
  useEffect(() => {
    if (!isNative()) return;
    document.documentElement.dataset.native = "ios";
    void initNative();
  }, []);
  return null;
}
