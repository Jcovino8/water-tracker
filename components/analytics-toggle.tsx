"use client";

import { useEffect, useState } from "react";
import { analyticsEnabled, setAnalyticsEnabled } from "@/lib/analytics";
import { Icon, Toggle } from "@/components/ui";

/** Profile row: withdraw or give consent for product analytics. */
export function AnalyticsToggle() {
  const [on, setOn] = useState<boolean | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read the local preference after mount
  useEffect(() => { setOn(analyticsEnabled()); }, []);
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-surface-3"><Icon name="chart-dots" size={18} /></span>
      <span className="min-w-0 flex-1"><span className="block text-[0.9375rem] font-medium">Share usage analytics</span><span className="block text-[0.8125rem] text-ink-3">App events like logging a drink or hitting your goal, to help us improve Fathom. Never your height, weight or health app data.</span></span>
      {on !== null && <Toggle label="Share usage analytics" checked={on} onChange={(v) => { setAnalyticsEnabled(v); setOn(v); }} />}
    </div>
  );
}
