import { fetchCoachSettings } from "@/lib/coach";
import { crewMem } from "@/lib/crew-mem";
import { fetchGroupInvites, fetchMyGroups } from "@/lib/groups";
import { fetchHabitProfile } from "@/lib/habits";
import { fetchCrew, fetchHealthConnections, fetchMyCheersToday, fetchOverview } from "@/lib/tally";
import { trendWindow } from "@/lib/trend-window";
import { hasView, putView } from "@/lib/view-cache";

/** Loads the other tabs' first screen in the background after launch, so their first open has content instead of placeholders.
 *  Never overwrites what a page already loaded. Failures are ignored: the page loads its own data when opened. */
export function warmTabs() {
  const seed = async <T,>(key: string, get: () => Promise<T>) => {
    if (hasView(key)) return;
    const v = await get();
    if (!hasView(key)) putView(key, v);
  };
  void Promise.allSettled([
    (async () => {
      if (hasView("trends.data")) return;
      const w = trendWindow(await fetchOverview(14), "7");
      if (hasView("trends.data")) return;
      putView("trends.data", { "7": w.data }); putView("trends.prior", { "7": w.prior });
    })(),
    seed("habits", fetchHabitProfile),
    seed("reminders.settings", fetchCoachSettings),
    seed("health.conns", fetchHealthConnections),
    (async () => {
      if (crewMem.crew) return;
      const [crew, cheered] = await Promise.all([fetchCrew(1, null), fetchMyCheersToday()]);
      if (!crewMem.crew) { crewMem.crew = crew; crewMem.cheered = cheered; }
    })(),
    fetchMyGroups().then((g) => { crewMem.groups ??= g; }),
    fetchGroupInvites().then((i) => { crewMem.invites ??= i; }),
  ]);
}
