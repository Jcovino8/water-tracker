"use client";

import Link from "next/link";
import { AppHeader } from "@/components/inbox";
import { HealthPanel } from "@/components/health-panel";
import { Icon } from "@/components/ui";

/** Full-page version for links; Profile opens the same panel in a sheet. */
export default function Page() {
  return (
    <div>
      <AppHeader title="Health sync" subtitle="Connected apps" left={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></Link>} />
      <div className="mt-4"><HealthPanel /></div>
    </div>
  );
}
