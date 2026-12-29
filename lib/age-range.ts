"use client";

// Apple Declared Age Range (Texas SB 2420 and similar state laws). iOS app only.
// We keep only a coarse band plus when we checked, on this device. The raw response never leaves the
// plugin call: nothing is sent to Supabase, analytics or the coach.

import { isNative } from "@/lib/native";

export type AgeBand = "under13" | "teen" | "adult" | "unknown";
type AgeResponse = { status: "shared" | "declined" | "unavailable"; lowerBound?: number; upperBound?: number; parentalControls?: boolean };
type Stored = { band: AgeBand; at: number };

const KEY = "fathom:age-band";
const RECHECK_MS = 30 * 24 * 60 * 60 * 1000;
export const AGE_EVENT = "fathom:age-band";

/** Maps Apple's response (gates 13, 16, 18) to a band. Unknown when nothing was shared. */
export function bandFrom(r: AgeResponse | null | undefined): AgeBand {
  if (!r || r.status !== "shared") return "unknown";
  if (typeof r.upperBound === "number" && r.upperBound < 13) return "under13";
  if (typeof r.lowerBound === "number" && r.lowerBound >= 18) return "adult";
  if (typeof r.lowerBound === "number" || typeof r.upperBound === "number") return "teen";
  return "unknown";
}

export function storedAgeBand(): AgeBand {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    return s && ["under13", "teen", "adult", "unknown"].includes(s.band) ? s.band : "unknown";
  } catch { return "unknown"; }
}

function store(band: AgeBand) {
  try { localStorage.setItem(KEY, JSON.stringify({ band, at: Date.now() } satisfies Stored)); } catch { /* storage disabled */ }
  window.dispatchEvent(new Event(AGE_EVENT));
}

let inFlight: Promise<AgeBand> | null = null;

/** Asks Apple once per 30 days (and always again while the band is under13, so a corrected age unblocks). */
export function checkAgeBand(): Promise<AgeBand> {
  if (typeof window === "undefined" || !isNative()) return Promise.resolve("unknown");
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    if (s && s.band !== "under13" && Date.now() - s.at < RECHECK_MS) return Promise.resolve(s.band);
  } catch { /* re-check */ }
  inFlight ??= (async () => {
    try {
      const { registerPlugin } = await import("@capacitor/core");
      const AgeRange = registerPlugin<{ request(): Promise<AgeResponse> }>("AgeRange");
      // Runs in the background: the app stays usable while Apple's sheet is up.
      const r = await AgeRange.request();
      const band = bandFrom(r);
      store(band);
      return band;
    } catch {
      return storedAgeBand();
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
// TODO(0037): re-check on PermissionKit significant-change status and handle App Store RESCIND_CONSENT
// server notifications (needs App Store Connect setup; tracked in docs/overnight/STATUS.md under Needs Jack).
