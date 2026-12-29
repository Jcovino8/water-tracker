import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink } from "@/components/legal/back-link";

export function LegalPage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-[#f3eff8] text-ink">
      <div className="mx-auto max-w-[680px] px-6 pb-16 pt-[max(env(safe-area-inset-top),32px)]">
        <BackLink />
        <h1 className="mt-4 text-[32px] font-bold leading-tight">{title}</h1>
        {updated && <p className="mt-1 text-[0.875rem] text-ink-3">Last updated {updated}</p>}
        <div className="legal mt-8 space-y-4 text-[0.9375rem] leading-relaxed text-ink-2 [&_h2]:mt-8 [&_h2]:text-[1.1875rem] [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_a]:font-medium [&_a]:text-hydro">
          {children}
        </div>
        <p className="mt-12 flex gap-5 text-[0.875rem]"><Link href="/privacy" className="text-ink-3">Privacy</Link><Link href="/terms" className="text-ink-3">Terms</Link><Link href="/support" className="text-ink-3">Support</Link></p>
      </div>
    </main>
  );
}
