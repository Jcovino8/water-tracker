"use client";
import { useCachedState } from "@/lib/view-cache";
import { NotificationBell } from "@/components/inbox";

import Link from "next/link";
import { FormEvent, Fragment, useEffect, useRef, useState } from "react";
import { askCoach, ChatMessage, clearChat, errorText, fetchChat, fetchOverview, fetchProfile, Overview, tidyCoachText } from "@/lib/tally";
import { fetchAiConsent, setAiConsent } from "@/lib/coach";
import { Moji, type MojiName } from "@/components/tallymoji";
import { longPress, ReportSheet } from "@/components/report-sheet";
import { Button, Card, Icon, Label, Notice, PageHeader, Skeleton } from "@/components/ui";

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Up to 4 prompts picked from the user's real state (0026). Without an overview it falls back to the two that always apply. */
function starters(o: Overview | null, hour: number): string[] {
  const out = ["How am I doing today?"];
  const remind = hour < 15 ? "Remind me at 3 PM" : hour < 20 ? "Remind me in an hour" : null;
  if (!o) return remind ? [...out, remind] : out;
  const goal = o.today_goal_oz || o.goal_oz;
  const behind = o.today_oz < goal;
  if (behind) out.push("What should I drink next?");
  if (o.current_streak > 0 && behind) out.push("Will I keep my streak?");
  if (!o.first_day || daysBetween(o.first_day, o.today) < 3) out.push("What can you do?");
  const y = new Date(Date.parse(o.today) - 86400000).toISOString().slice(0, 10);
  const yd = o.daily.find((d) => d.date === y);
  if (o.first_day && o.first_day <= y && (!yd || yd.oz < (yd.goal || o.goal_oz) * 0.5)) out.push("Fill in what I drank yesterday");
  if (remind) out.push(remind);
  if (o.active_days >= 3) out.push("When do I usually fall behind?", "What's my worst day of the week?");
  if (o.today_adjustments.some((a) => !a.detail?.dismissed)) out.push("Why did my goal change?");
  return out.slice(0, 4);
}

// The chat starts fresh each day on screen. The coach still remembers past conversations; only the view resets.
const isToday = (m: { created_at: string }) => new Date(m.created_at).toDateString() === new Date().toDateString();
function greeting(name: string | null) {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return `${part}${name ? `, ${name}` : ""}. How can I help today?`;
}

export default function CoachChatPage() {
  const [firstName, setFirstName] = useCachedState<string | null>("coach.name", null);
  useEffect(() => { fetchProfile().then((p) => setFirstName(p.display_name?.split(" ")[0] || null)).catch(() => {}); }, [setFirstName]);
  const [messages, setMessages] = useCachedState<ChatMessage[] | null>("coach.messages", null);
  const [input, setInput] = useState("");
  const [reported, setReported] = useState<ChatMessage | null>(null);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState("");
  // 0142: the AI provider is out (quota) and replies come from stats only. Cleared by the next AI reply.
  const [resting, setResting] = useState(false);
  const [fallbackIds, setFallbackIds] = useState<Set<string>>(() => new Set());
  // undefined = loading. Nothing is sent to the AI provider until the user allows it (App Store 5.1.2(i)).
  const [consent, setConsent] = useState<string | null | undefined>(undefined);
  const [allowing, setAllowing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const input$ = useRef<HTMLInputElement>(null);
  const [fill, setFill] = useState<"today" | "yesterday" | null>(() => {
    const f = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("fill");
    return f === "today" || f === "yesterday" ? f : null;
  });
  useEffect(() => { if (fill) setTimeout(() => input$.current?.focus(), 300); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- focus once on open

  // The fill-in prompt stays where it was asked (after the history that existed on open), not pinned below new replies.
  const [fillAt, setFillAt] = useState(0);
  useEffect(() => { fetchChat().then((all) => { const m = all.filter(isToday); setFillAt(m.length); setMessages(m); }).catch((e) => { setMessages([]); setError(errorText(e)); }); }, [setMessages]);
  useEffect(() => { fetchAiConsent().then(setConsent).catch(() => setConsent(null)); }, []);
  const [overview, setOverview] = useState<Overview | null>(null);
  useEffect(() => { fetchOverview(30).then(setOverview).catch(() => {}); }, [messages?.length]);
  const chips = starters(overview, new Date().getHours());
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, thinking]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || thinking || !consent) return;
    setInput(""); setError("");
    const mine: ChatMessage = { id: crypto.randomUUID(), role: "user", content: q, created_at: new Date().toISOString() };
    setMessages((m) => [...(m ?? []), mine]);
    setThinking(true);
    try {
      const { reply, changed, ai } = await askCoach(q, fill ?? undefined);
      if (changed) setFill(null);
      const id = crypto.randomUUID();
      setResting(ai === false);
      if (ai === false) setFallbackIds((s) => new Set(s).add(id));
      setMessages((m) => [...(m ?? []), { id, role: "assistant", content: tidyCoachText(reply), created_at: new Date().toISOString() }]);
    } catch (e) {
      // The server refused because consent isn't on record (0131): show the consent card, not an error.
      if (e instanceof Error && e.message === "consent_required") setConsent(null); else setError(errorText(e));
      setMessages((m) => (m ?? []).filter((x) => x.id !== mine.id));
      setInput(q);
    } finally { setThinking(false); }
  }

  const onSubmit = (e: FormEvent) => { e.preventDefault(); send(input); };

  async function allow() {
    setAllowing(true); setError("");
    try { setConsent(await setAiConsent(true)); if (fill) setTimeout(() => input$.current?.focus(), 100); }
    catch (e) { setError(errorText(e)); } finally { setAllowing(false); }
  }
  const gated = consent !== undefined && !consent;
  const shown = messages?.filter(isToday) ?? null;

  return (
    <div className="flex min-h-[calc(100dvh-110px)] flex-col">
      <PageHeader left={<NotificationBell />} title="Coach" subtitle="Ask anything"
        right={<div className="flex gap-2">
          {!!shown?.length && <button type="button" aria-label="Clear chat" onClick={async () => { if (confirm("Clear this conversation and everything the coach remembers about you?")) { await clearChat().catch(() => {}); setFillAt(0); setMessages([]); } }} className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="trash" size={17} /></button>}
          <Link href="/coach/reminders" aria-label="Reminder settings" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="clock" size={18} /></Link>
        </div>} />

      <div className="flex-1 space-y-3 pb-4 pt-3" role="log" aria-live="polite" aria-relevant="additions" aria-label="Coach conversation">
        {shown === null ? (
          <><Skeleton className="h-16 w-3/4" /><Skeleton className="ml-auto h-12 w-1/2" /></>
        ) : gated && shown.length === 0 ? null : (
          <>
            <div className="flex items-end gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-surface-2"><Moji name="drop" size={20} /></span>
              <p className="max-w-[82%] rounded-[20px] rounded-bl-md bg-surface-2 px-4 py-2.5 text-[0.9375rem] leading-relaxed">{greeting(firstName)}</p>
            </div>
            {shown.length === 0 && !resting && (
              <div className="flex flex-col gap-2 pl-10">
                {chips.map((c) => (
                  <button key={c} type="button" onClick={() => send(c)} className="rounded-[14px] border border-line bg-surface px-4 py-2.5 text-left text-[0.9375rem] active:scale-[0.99]">{c}</button>
                ))}
              </div>
            )}
            {shown.map((m, i) => (
            <Fragment key={m.id}>
            {fill && !gated && i === fillAt && <FillPrompt fill={fill} />}
            <div className={`flex items-end gap-2 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-surface-2"><Moji name="drop" size={20} /></span>}
              <p {...(m.role === "assistant" ? longPress(() => setReported(m)) : {})} className={`max-w-[82%] select-none whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-[0.9375rem] leading-relaxed ${m.role === "user" ? "rounded-br-md bg-hydro text-white" : "rounded-bl-md bg-surface-2"}`}>{m.content}</p>
            </div>
            {fallbackIds.has(m.id) && <p className="-mt-2 pl-10 text-[0.75rem] text-ink-3">Quick answer from your stats</p>}
            </Fragment>
            ))}
            {fill && !gated && fillAt >= shown.length && <FillPrompt fill={fill} />}
          </>
        )}
        {thinking && (
          <div className="flex items-end gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-surface-2"><Moji name="drop" size={20} /></span>
            <span className="flex gap-1 rounded-[20px] rounded-bl-md bg-surface-2 px-4 py-3.5">
              {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${i * 120}ms` }} />)}
            </span>
          </div>
        )}
        {fill && !gated && messages !== null && fillAt >= messages.length && !thinking && <FillPrompt fill={fill} />}
        {gated && <CoachValueCard />}
        {gated && <AiConsentCard busy={allowing} onAllow={allow} />}
        {error && <Notice>{error}</Notice>}
        <div ref={end} />
      </div>

      {!gated && !resting && !!messages?.length && !thinking && !input && (
        <div role="group" aria-label="Suggested questions" className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,#000_88%,transparent)] [scrollbar-width:none]">
          {chips.map((s) => (
            <button key={s} type="button" onClick={() => send(s)} className="h-9 shrink-0 rounded-full border border-line bg-surface-2 px-3.5 text-[0.875rem] font-medium backdrop-blur active:scale-[0.97]">{s}</button>
          ))}
        </div>
      )}
      {!gated && <div className="sticky bottom-[calc(88px+env(safe-area-inset-bottom))]">
      {resting && (
        <div role="group" aria-label="The coach is resting. Full replies are back later today. Your stats, streak and reminders still work."
          className="mb-2 flex items-center gap-3 rounded-[18px] border border-line bg-surface/90 px-3.5 py-3 backdrop-blur-xl">
          <Moji name="moon" size={22} className="shrink-0" />
          <span className="min-w-0 flex-1" aria-hidden>
            <span className="block text-[0.875rem] font-semibold">The coach is resting</span>
            <span className="block text-[0.8125rem] text-ink-2">Full replies are back later today. Your stats, streak and reminders still work.</span>
          </span>
          <Link href="/" className="flex min-h-11 shrink-0 items-center text-[0.8125rem] font-semibold text-hydro">Log on Today</Link>
        </div>
      )}
      <form onSubmit={onSubmit} className="flex items-center gap-2 rounded-full border border-line bg-surface-2/95 p-1.5 pl-4 backdrop-blur">
        <input ref={input$} value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} placeholder={fill && messages !== null ? `What did you drink ${fill}?` : "Ask your coach…"} aria-label="Message"
          className="h-10 min-w-0 flex-1 bg-transparent text-[1rem] outline-none placeholder:text-ink-3" />
        <button type="submit" disabled={!input.trim() || thinking} aria-label="Send"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-hydro text-white transition disabled:opacity-30">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </form>
      </div>}
      <ReportSheet open={!!reported} onClose={() => setReported(null)} kind="coach" context={{ reply: reported?.content?.slice(0, 1000), message_id: reported?.id }} />
      <p className="mt-2 mb-1 text-center text-[0.75rem] font-medium text-ink-2">General guidance, not medical advice.{!!messages?.some((m) => m.role === "assistant") && " Press and hold a reply to report it."}</p>
    </div>
  );
}

function FillPrompt({ fill }: { fill: "today" | "yesterday" }) {
  return (
    <div className="flex items-end gap-2">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-surface-2"><Moji name="drop" size={20} /></span>
      <p className="max-w-[82%] rounded-[20px] rounded-bl-md bg-surface-2 px-4 py-2.5 text-[0.9375rem] leading-relaxed">
        Tell me roughly what you drank {fill} and I&apos;ll log it for you. Something like &quot;2 coffees in the morning, my bottle at lunch, a couple glasses with dinner.&quot;
      </p>
    </div>
  );
}

/** What the coach is for, shown above the consent ask (0187). Read-only: nothing can be sent before consent. */
const VALUE_ROWS: { moji: MojiName; text: string }[] = [
  { moji: "tap", text: "Tells you what to drink next, based on your day" },
  { moji: "sparkle", text: "Logs drinks from a sentence, like \u201c2 coffees this morning\u201d" },
  { moji: "hourglass", text: "Sets a reminder when you ask, like \u201cremind me at 3 PM\u201d" },
];
function CoachValueCard() {
  return (
    <Card className="p-4">
      <Label>What the coach does</Label>
      <ul className="mt-2.5 space-y-2.5">
        {VALUE_ROWS.map((r) => (
          <li key={r.moji} className="flex items-center gap-3">
            <Moji name={r.moji} size={24} className="shrink-0" />
            <span className="text-[0.9375rem] leading-snug">{r.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-[0.8125rem] text-ink-3">Ask anything about your hydration. Answers use your real logs.</p>
    </Card>
  );
}

function AiConsentCard({ busy, onAllow }: { busy: boolean; onAllow: () => void }) {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <Moji name="sparkle" size={40} />
        <div className="min-w-0 flex-1">
          <p className="text-[1.0625rem] font-semibold">Coach uses AI</p>
          <p className="mt-1.5 text-[0.875rem] leading-relaxed text-ink-2">
            To answer, Fathom sends your messages and your hydration data to Groq, an outside AI provider. That includes your name, goal, bottle size, wake and sleep times, drinks, streaks, patterns, goal adjustments (including workouts from connected health apps) and what the coach remembers about you.
          </p>
          <p className="mt-2 text-[0.875rem] leading-relaxed text-ink-2">
            Nothing is sent until you allow it. You can turn this off any time in Coach › Reminders. <Link href="/privacy" className="font-medium text-hydro underline-offset-2 hover:underline">Privacy policy</Link>
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2">
        <Button loading={busy} onClick={onAllow}>Allow and continue</Button>
        <Link href="/" className="flex h-11 items-center justify-center rounded-full text-[0.9375rem] font-semibold text-ink-2">Not now</Link>
      </div>
    </Card>
  );
}
