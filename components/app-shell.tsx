"use client";

import { AgeGate } from "@/components/age-gate";
import { identify } from "@/lib/analytics";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { normalizeAddUsername, normalizeJoinCode, savePendingAdd, savePendingJoin, takePendingAdd, takePendingJoin } from "@/lib/pending-join";
import { browserSupabase } from "@/lib/supabase-browser";
import { flushPendingAvatar } from "@/lib/avatar";
import { applySignupProfile, hasSeenOnboarding } from "@/lib/onboarding";
import { clearWidget, syncHealthKit } from "@/lib/native";
import { syncTimezone } from "@/lib/tally";
import { clearRecoveryOnly, isRecoveryOnly } from "@/lib/recovery-guard";
import { fetchMyGroups } from "@/lib/groups";
import { registerServiceWorker } from "@/components/install-prompt";
import { resyncPush } from "@/lib/coach";
import { Icon, IconName, Toaster } from "@/components/ui";
import { HOME_READY, markVisited } from "@/lib/view-cache";
import { warmTabs } from "@/lib/warm-tabs";
import { AppTour } from "@/components/app-tour";
import { FathomMark } from "@/components/fathom-logo";
import { AnimatePresence, MotionConfig, motion } from "motion/react";

const SessionContext = createContext<{ userId: string; email: string } | null>(null);
export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside AppShell");
  return s;
}

const tabs: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/trends", label: "Trends", icon: "trends" },
  { href: "/manual-log", label: "Log", icon: "plus" },
  { href: "/social", label: "Crew", icon: "crew" },
  { href: "/profile", label: "Profile", icon: "user" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<{ userId: string; email: string } | null>(null);

  // Background scene per tab (purely visual)
  const scene = pathname.startsWith("/trends") ? "trends"
      : pathname.startsWith("/manual-log") ? "log"
      : pathname.startsWith("/social") || pathname.startsWith("/groups") ? "crew"
      : pathname.startsWith("/profile") || pathname.startsWith("/achievements") || pathname.startsWith("/level") || pathname.startsWith("/moderation") ? "profile"
      : "";
  useEffect(() => () => markVisited(pathname), [pathname]);

  useEffect(() => {
    let alive = true;
    registerServiceWorker();
    browserSupabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      if (data.session && isRecoveryOnly(data.session)) {
        // A reset link opened here but the reset wasn't finished: don't open the app as that account (0133).
        await browserSupabase.auth.signOut({ scope: "local" }).catch(() => {});
        clearRecoveryOnly();
        if (!alive) return;
        window.location.replace("/login");
        return;
      }
      if (!data.session) {
        // First visit goes straight to onboarding (the intro video is parked until we have real bottle footage);
        // returning users get the login screen.
        // Keep the query (invite codes, notification deep links), and remember an invite code across signup (0085).
        const qs = new URLSearchParams(window.location.search);
        const join = qs.get("join"), add = qs.get("add");
        savePendingJoin(join);
        savePendingAdd(add); // friend invite link (0156)
        const here = window.location.pathname + window.location.search;
        window.location.replace(!hasSeenOnboarding() && (window.location.pathname === "/" || normalizeJoinCode(join) || normalizeAddUsername(add)) ? "/get-started" : `/login?next=${encodeURIComponent(here)}`);
        return;
      }
      // Signed in with an invite opened earlier while signed out: open its join sheet (once).
      const pendingJoin = takePendingJoin();
      const onJoinLink = window.location.pathname === "/social" && new URLSearchParams(window.location.search).has("join");
      if (pendingJoin && !onJoinLink) { window.location.replace(`/social?join=${pendingJoin}`); return; }
      const pendingAdd = takePendingAdd();
      const onAddLink = window.location.pathname === "/social" && new URLSearchParams(window.location.search).has("add");
      if (pendingAdd && !onAddLink) { window.location.replace(`/social?add=${pendingAdd}`); return; }
      // Sync the zone before any page mounts so Today's first load and new logs use the device's day (0102).
      await syncTimezone();
      if (!alive) return;
      setSession({ userId: data.session.user.id, email: data.session.user.email ?? "" });
      identify(data.session.user.id);
      resyncPush().catch(() => {});
      applySignupProfile(data.session.user.created_at).catch(() => {});
      syncHealthKit().catch(() => {});
      flushPendingAvatar(data.session.user.email ?? "").then((done) => { if (done) window.dispatchEvent(new Event("tally:avatar")); });
    });
    const { data: sub } = browserSupabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { clearWidget(); window.location.replace("/login"); }
    });
    // Travelers: on return to the app, re-sync the zone and tell pages to reload if it changed (0102).
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      syncTimezone().then((changed) => { if (changed && alive) window.dispatchEvent(new Event("tally:tz")); });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; sub.subscription.unsubscribe(); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  const crewUnread = useGroupUnread(session?.userId ?? null, pathname);

  // Branded launch screen: shown from first paint until signed in, for at least a beat so it never flashes.
  const [minShown, setMinShown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMinShown(true), 1100); return () => clearTimeout(t); }, []);
  // Dynamic Type (0045): follow iOS Larger Text, capped at 21px root (~1.31x) so layouts hold.
  useEffect(() => {
    applyDynamicType();
    const onVis = () => { if (document.visibilityState === "visible") applyDynamicType(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  // On Home, also wait for its first data (3 s at most), so the app opens on content instead of grey placeholders.
  const [homeReady, setHomeReady] = useState(false);
  useEffect(() => {
    const ready = () => setHomeReady(true);
    const t = setTimeout(ready, 3000);
    window.addEventListener(HOME_READY, ready);
    return () => { clearTimeout(t); window.removeEventListener(HOME_READY, ready); };
  }, []);
  const [launched, setLaunched] = useState(false); // once lifted, it never comes back while moving between tabs
  const launching = !launched && (!session || !minShown || (pathname === "/" && !homeReady));
  // Then load the other tabs' data and backgrounds quietly, before they're opened.
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    if (launching) return;
    const t = setTimeout(() => { setLaunched(true); setWarm(true); warmTabs(); }, 600);
    return () => clearTimeout(t);
  }, [launching]);

  return (
    <SessionContext.Provider value={session}>
      <MotionConfig reducedMotion="user">
      <AnimatePresence>{launching && <LaunchScreen key="launch" />}</AnimatePresence>
      <Scenes scene={scene} warm={warm} />
      <Toaster />
      {session && <AppTour userId={session.userId} />}
      {session && <AgeGate />}
      <div data-app-bg className="mx-auto min-h-dvh w-full max-w-[480px] px-5 pb-[calc(96px+env(safe-area-inset-bottom))]">
        {session ? children : <div className="min-h-[70dvh]" />}
      </div>
      <nav data-app-bg aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/65 backdrop-blur-xl">
        <ul className="mx-auto flex max-w-[480px] items-end justify-around px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2">
          {tabs.map((t) => {
            const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href) || (t.href === "/social" && pathname.startsWith("/groups"));
            const center = t.href === "/manual-log";
            return (
              <li key={t.href} className="flex-1">
                <Link href={t.href} data-tour={`nav-${t.label.toLowerCase()}`} aria-current={active ? "page" : undefined} className="flex flex-col items-center gap-1 py-1">
                  {center ? (
                    <span className={`-mt-5 grid h-14 w-14 place-items-center rounded-full shadow-[0_8px_30px_rgba(47,211,240,0.35)] transition active:scale-95 ${active ? "bg-ink text-white" : "bg-hydro text-white"}`}>
                      <Icon name="plus" size={26} stroke={2.6} />
                    </span>
                  ) : (
                    <span className="relative">
                      <Icon name={t.icon} size={22} className={active ? "text-ink" : "text-ink-3"} />
                      {t.href === "/social" && crewUnread > 0 && <span aria-hidden className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-hydro ring-2 ring-black" />}
                    </span>
                  )}
                  <span className={`caps text-[10px] ${active ? "text-ink" : "text-ink-3"}`}>{t.label}{t.href === "/social" && crewUnread > 0 && <span className="sr-only">, {crewUnread} unread</span>}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      </MotionConfig>
    </SessionContext.Provider>
  );
}

const SCENES = ["trends", "log", "crew", "profile"] as const;
/** Tab backgrounds, stacked and crossfaded over Home's lake (body::before). They load ahead of time so a tab never opens on a blank or half-loaded photo. */
function Scenes({ scene, warm }: { scene: string; warm: boolean }) {
  return SCENES.map((s) => (warm || s === scene) && (
    <div key={s} aria-hidden data-scene-layer className={`pointer-events-none fixed inset-0 z-[-1] bg-cover bg-top bg-no-repeat transition-opacity duration-200 ease-out will-change-[opacity] ${s === scene ? "opacity-100" : "opacity-0"}`}
      style={{ backgroundImage: `url(/bg-${s}.jpg)` }} />
  ));
}

/** Unread group chat messages plus pending friend requests; refreshes on navigation, focus, new messages and when a chat is read. */
function useGroupUnread(userId: string | null, pathname: string) {
  const [n, setN] = useState(0);
  const loadRef = useRef<(() => void) | null>(null);
  // One realtime channel per signed-in user (0097): navigation no longer resubscribes, and only the
  // user's own incoming rows arrive. DELETE events skip RLS and go to everyone, so they aren't subscribed.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        Promise.all([
          fetchMyGroups().then((g) => g.reduce((s, x) => s + x.unread, 0)).catch(() => 0),
          browserSupabase.rpc("get_incoming_request_count").then(({ data }) => Number(data ?? 0), () => 0),
        ]).then(([msgs, reqs]) => { if (alive) setN(msgs + reqs); });
      }, 300);
    };
    loadRef.current = load;
    load();
    const ch = browserSupabase.channel(`crew-unread:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages" }, load)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "friendships", filter: `addressee_id=eq.${userId}` }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "friendships", filter: `addressee_id=eq.${userId}` }, load)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_invites", filter: `invitee_id=eq.${userId}` }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "group_invites", filter: `invitee_id=eq.${userId}` }, load)
      .subscribe();
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("tally:groups-read", load);
    return () => {
      alive = false; clearTimeout(timer); loadRef.current = null;
      browserSupabase.removeChannel(ch);
      document.removeEventListener("visibilitychange", onVis); window.removeEventListener("tally:groups-read", load);
    };
  }, [userId]);
  // Navigation refreshes the count (covers cancelled requests and deleted invites) without resubscribing.
  useEffect(() => { loadRef.current?.(); }, [pathname]);
  return n;
}

export function LaunchScreen() {
  return (
    <motion.div aria-label="Loading Fathom" role="status"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#f3eff8]"
      exit={{ opacity: 0, scale: 1.04 }} transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}>
      <div aria-hidden className="absolute inset-0 bg-[url(/bg-lake-v2.jpg)] bg-cover bg-top" />
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(243,239,248,0.55),rgba(243,239,248,0.15)_70%)]" />
      <motion.div className="relative flex flex-col items-center"
        initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}>
        <span className="grid h-24 w-24 place-items-center rounded-[28px] border border-white/70 bg-white/80 shadow-[0_20px_60px_rgba(58,127,179,0.28)] backdrop-blur-xl">
          <FathomMark size={62} color="var(--hydro)" />
        </span>
        <h1 className="num mt-6 text-[46px] font-bold uppercase leading-none tracking-[0.14em] text-ink [text-shadow:0_0_24px_rgba(255,255,255,0.6)]">Fathom</h1>
        <p className="mt-2 text-[0.8125rem] font-semibold uppercase tracking-[0.3em] text-ink-2">Sip. Tap. Track.</p>
        <span className="mt-10 block h-[3px] w-28 overflow-hidden rounded-full bg-ink/10">
          <motion.span className="block h-full w-1/3 rounded-full bg-hydro" animate={{ x: ["-100%", "300%"] }} transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }} />
        </span>
      </motion.div>
    </motion.div>
  );
}

/** iOS exposes the Larger Text setting only through the -apple-system-body font (17px at the default size).
 *  Elsewhere the probe doesn't resolve and the root stays at the browser default. */
function applyDynamicType() {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;font:-apple-system-body";
  if (!probe.style.font) { document.documentElement.style.fontSize = ""; delete document.documentElement.dataset.dt; return; }
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  const root = px ? Math.min(21, Math.max(16, Math.round((16 * px) / 17 * 10) / 10)) : 0;
  document.documentElement.style.fontSize = root ? `${root}px` : "";
  // Tight rows swap long labels for icons at the largest sizes (0130).
  if (root >= 20) document.documentElement.dataset.dt = "lg"; else delete document.documentElement.dataset.dt;
}
