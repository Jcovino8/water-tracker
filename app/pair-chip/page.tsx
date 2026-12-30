"use client";

import Link from "next/link";
import { AppHeader, InboxSheet } from "@/components/inbox";
import { TagPanel } from "@/components/tag-panel";
import { Icon, Toaster } from "@/components/ui";

/** Full-page version for links; Profile opens the same panel in a sheet. */
export default function Page() {
  return (
    <main className="min-h-dvh text-ink">
      <Toaster />
      <InboxSheet />
      <div className="mx-auto w-full max-w-[480px] px-5 pb-16">
        <AppHeader title="Fathom tag" subtitle="NFC tags"
          left={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></Link>} />
        <div className="mt-4"><TagPanel /></div>
      </div>
    </main>
  );
}
