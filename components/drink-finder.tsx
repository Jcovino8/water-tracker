"use client";

import { useEffect, useState } from "react";
import { Field, Icon, Notice, Sheet } from "@/components/ui";
import { drinkInfo, fmtOz } from "@/lib/tally";
import { Moji } from "@/components/tallymoji";
import { drinkTitle, searchDrinks, type DbDrink } from "@/lib/drink-db";

/** Search the drink database. A picked drink is saved and shows up as a box on the log screen. */
export function DrinkFinder({ open, onClose, onPick, saved, onForget }: { open: boolean; onClose: () => void; onPick: (d: DbDrink) => void; saved: DbDrink[]; onForget: (code: string) => void }) {
  const [q, setQ] = useState("");
  const [found, setHits] = useState<DbDrink[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErr] = useState("");

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ac = new AbortController();
    // Searches as you type; a short pause between keystrokes keeps it to one request.
    const t = setTimeout(() => {
      setLoading(true); setErr("");
      searchDrinks(term, ac.signal)
        .then(setHits)
        .catch((e) => { if (!ac.signal.aborted) setErr(e instanceof Error && e.message.startsWith("The drink") ? e.message : "Couldn't reach the drink database. Check your connection."); })
        .finally(() => { if (!ac.signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q]);

  // Closing clears the search, so it opens fresh next time.
  const close = () => { setQ(""); setHits(null); setErr(""); onClose(); };
  const pick = (d: DbDrink) => { setQ(""); setHits(null); setErr(""); onPick(d); };
  const short = q.trim().length < 2;
  const hits = short ? null : found;
  const err = short ? "" : errMsg;
  const row = (d: DbDrink, right?: React.ReactNode) => (
    <div key={d.code} className="flex items-center border-b border-line last:border-b-0">
      <button type="button" onClick={() => pick(d)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-70">
        <Moji name={drinkInfo(d.type).moji} size={24} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-semibold text-ink">{drinkTitle(d)}</span>
          <span className="block truncate text-[0.75rem] text-ink-3">
            {[d.name.includes(" oz") ? "" : `${fmtOz(d.servingOz)} oz`, d.sugarPerOz != null ? `${fmtOz(d.sugarPerOz * d.servingOz)} g sugar` : "sugar not listed", d.caffeinePerOz != null ? `${Math.round(d.caffeinePerOz * d.servingOz)} mg caffeine` : "", d.sodiumPerOz != null ? `${Math.round(d.sodiumPerOz * d.servingOz)} mg sodium` : ""].filter(Boolean).join(" · ")}
          </span>
        </span>
      </button>
      {right}
    </div>
  );

  return (
    <Sheet open={open} onClose={close} title="Look up a drink">
      <Field label="Drink or brand" placeholder="e.g. Coke, Celsius, Gatorade" value={q} onChange={(e) => setQ(e.target.value)} autoFocus enterKeyHint="search" />
      <div className="mt-3 max-h-[52vh] overflow-y-auto">
        {err && <Notice>{err}</Notice>}
        {loading && !short && !hits && <p className="py-6 text-center text-[0.875rem] text-ink-3">Searching…</p>}
        {hits && !hits.length && !loading && <p className="py-6 text-center text-[0.875rem] text-ink-3">No drinks found. Try the brand name.</p>}
        {hits?.map((d) => row(d))}
        {short && saved.length > 0 && (<>
          <p className="caps mb-1 mt-1 text-[0.625rem] text-ink-3">Your drinks</p>
          {saved.map((d) => row(d,
            <button type="button" onClick={() => onForget(d.code)} aria-label={`Remove ${drinkTitle(d)}`} className="grid h-11 w-11 place-items-center text-ink-3"><Icon name="close" size={16} /></button>))}
        </>)}
        {short && !saved.length && <p className="py-4 text-center text-[0.8125rem] text-ink-3">Search for your drink. It stays on your log screen for next time.</p>}
      </div>
      <p className="mt-3 text-center text-[0.6875rem] text-ink-3">Nutrition from Open Food Facts</p>
    </Sheet>
  );
}
