"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AuthFrame } from "@/components/auth-frame";

// Fallback for screens outside the app shell (sign-in, onboarding, legal) (0092).
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AuthFrame title="Something went wrong" subtitle="This screen hit a problem. Try again, or go back to Fathom.">
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => retry()} className="inline-flex h-14 w-full items-center justify-center rounded-full bg-ink px-6 text-[1rem] font-semibold text-white active:scale-[0.97]">
          Try again
        </button>
        <Link href="/" className="inline-flex h-12 w-full items-center justify-center rounded-full bg-surface-3 px-6 text-[0.9375rem] font-semibold text-ink active:scale-[0.97]">
          Back to Fathom
        </Link>
      </div>
    </AuthFrame>
  );
}
