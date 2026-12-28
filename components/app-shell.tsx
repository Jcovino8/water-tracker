"use client";

import { identify } from "@/lib/analytics";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { flushPendingAvatar } from "@/lib/avatar";
import { syncTimezone } from "@/lib/tally";
import { fetchMyGroups } from "@/lib/groups";
import { registerServiceWorker } from "@/components/install-prompt";
import { Icon, IconName, Toaster } from "@/components/ui";
import { AppTour } from "@/components/app-tour";

const SessionContext = createContext<{ userId: string; email: string } | null>(null);
export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside AppShell");
  return s;
}

const tabs: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Today", icon: "home" },
  { href: "/trends", label: "Trends", icon: "trends" },
  { href: "/manual-log", label: "Log", icon: "plus" },
  { href: "/social", label: "Crew", icon: "crew" },
  { href: "/profile", label: "Profile", icon: "user" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<{ userId: string; email: string } | null>(null);

  // Background scene per tab (purely visual)
  useEffect(() => {
    const scene = pathname.startsWith("/trends") ? "trends"
      : pathname.startsWith("/manual-log") ? "log"
      : pathname.startsWith("/social") || pathname.startsWith("/groups") ? "crew"
      : pathname.startsWith("/profile") || pathname.startsWith("/achievements") || pathname.startsWith("/level") ? "profile"
      : "";
    if (scene) document.body.dataset.scene = scene; else delete document.body.dataset.scene;
  }, [pathname]);

  useEffect(() => {
    let alive = true;
    registerServiceWorker();
    browserSupabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      if (!data.session) {
        window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      setSession({ userId: data.session.user.id, email: data.session.user.email ?? "" });
      identify(data.session.user.id);
      syncTimezone();
      flushPendingAvatar(data.session.user.email ?? "").then((done) => { if (done) window.dispatchEvent(new Event("tally:avatar")); });
    });
    const { data: sub } = browserSupabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") window.location.replace("/login");
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const crewUnread = useGroupUnread(!!session, pathname);

  return (
    <SessionContext.Provider value={session}>
      <Toaster />
      {session && <AppTour userId={session.userId} />}
      <div className="mx-auto min-h-dvh w-full max-w-[480px] px-5 pb-[calc(96px+env(safe-area-inset-bottom))]">
        {session ? children : <BootSplash />}
      </div>
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/65 backdrop-blur-xl">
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
                      {t.href === "/social" && crewUnread > 0 && <span aria-label={`${crewUnread} unread`} className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-hydro ring-2 ring-black" />}
                    </span>
                  )}
                  <span className={`caps text-[10px] ${active ? "text-ink" : "text-ink-3"}`}>{t.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </SessionContext.Provider>
  );
}

/** Unread group chat messages plus pending friend requests; refreshes on navigation, focus, new messages and when a chat is read. */
function useGroupUnread(enabled: boolean, pathname: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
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
    load();
    const ch = browserSupabase.channel("crew-unread").on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "group_invites" }, load).subscribe();
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("tally:groups-read", load);
    return () => { alive = false; clearTimeout(timer); browserSupabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("tally:groups-read", load); };
  }, [enabled, pathname]);
  return n;
}

function BootSplash() {
  return (
    <div className="grid min-h-[70dvh] place-items-center">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-ink/15 border-t-hydro" />
    </div>
  );
}
