"use client";

import type { ReactNode } from "react";
import { Moji } from "@/components/tallymoji";
import { Card } from "@/components/ui";

/** Crew's three sections share one shape: a card of rows, then a footer with the section's main action on the right. */
export function CrewCard({ children, left, action }: { children: ReactNode; left?: ReactNode; action: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      {children}
      <div className="flex items-center justify-between gap-3 border-t border-line px-4">{left ?? <span />}{action}</div>
    </Card>
  );
}
export function CrewLink({ children, onClick, quiet, ...rest }: { children: ReactNode; onClick: () => void; quiet?: boolean; "data-tour"?: string; "aria-expanded"?: boolean }) {
  return (
    <button type="button" onClick={onClick} {...rest}
      className={`flex min-h-12 items-center gap-1.5 whitespace-nowrap text-[0.875rem] font-semibold active:opacity-60 ${quiet ? "text-ink-2" : "text-hydro"}`}>{children}</button>
  );
}

/** A section with nothing in it yet: what it's for, in the same row shape. */
export function CrewEmpty({ moji, title, body }: { moji: "trophy" | "party"; title: string; body: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-4">
      <span className="grid w-11 shrink-0 place-items-center"><Moji name={moji} size={30} /></span>
      <div className="min-w-0 flex-1"><p className="text-[0.9375rem] font-semibold">{title}</p><p className="mt-0.5 text-[0.8125rem] leading-snug text-ink-2">{body}</p></div>
    </div>
  );
}
