"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { flushPendingAvatar } from "@/lib/avatar";
import { syncTimezone } from "@/lib/tally";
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
      syncTimezone();
      flushPendingAvatar(data.session.user.email ?? "").then((done) => { if (done) window.dispatchEvent(new Event("tally:avatar")); });
    });
    const { data: sub } = browserSupabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") window.location.replace("/login");
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  return (
    <SessionContext.Provider value={session}>
      <Toaster />
      {session && <AppTour userId={session.userId} />}
      <div className="mx-auto min-h-dvh w-full max-w-[480px] px-5 pb-[calc(96px+env(safe-area-inset-bottom))]">
        {session ? children : <BootSplash />}
      </div>
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-black/85 backdrop-blur-xl">
        <ul className="mx-auto flex max-w-[480px] items-end justify-around px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2">
          {tabs.map((t) => {
            const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
            const center = t.href === "/manual-log";
            return (
              <li key={t.href} className="flex-1">
                <Link href={t.href} data-tour={`nav-${t.label.toLowerCase()}`} aria-current={active ? "page" : undefined} className="flex flex-col items-center gap-1 py-1">
                  {center ? (
                    <span className={`-mt-5 grid h-14 w-14 place-items-center rounded-full shadow-[0_8px_30px_rgba(47,211,240,0.35)] transition active:scale-95 ${active ? "bg-white text-black" : "bg-hydro text-black"}`}>
                      <Icon name="plus" size={26} stroke={2.6} />
                    </span>
                  ) : (
                    <Icon name={t.icon} size={22} className={active ? "text-ink" : "text-ink-3"} />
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

function BootSplash() {
  return (
    <div className="grid min-h-[70dvh] place-items-center">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-hydro" />
    </div>
  );
}
