"use client";

import Link from "next/link";

// In the iOS app there is no browser back button, so legal pages opened from onboarding or Profile need
// their own way back. Goes back in history when there is some, otherwise to the app root.
export function BackLink() {
  return (
    <Link href="/" onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back(); } }}
      className="inline-flex items-center gap-1 text-[0.875rem] font-semibold text-hydro">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 18-6-6 6-6" /></svg>
      Back
    </Link>
  );
}
