"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ONBOARDING_SEEN_KEY } from "@/lib/onboarding";

type Answer = "none" | "few" | "some" | "lots" | "unknown";

const answers: { value: Answer; label: string }[] = [
  { value: "none", label: "Uh... none yet" },
  { value: "few", label: "A glass or two" },
  { value: "some", label: "3-4 glasses" },
  { value: "lots", label: "I'm a hydration machine" },
  { value: "unknown", label: "Honestly, no idea" },
];

const answerReplies: Record<Answer, string> = {
  none: "No judgment. You're in very good company.",
  few: "A solid start. Most people stop right about there.",
  some: "Not bad at all. Let's see how that stacks up.",
  lots: "Love that. Let's make sure the numbers agree.",
  unknown: "That's the whole problem, right there.",
};

const finalLines: Record<Answer, string> = {
  none: "Today's the day you start the streak.",
  few: "Let's turn a glass or two into a full tank.",
  some: "You're close. Let's get you over the line, every day.",
  lots: "Time to prove it, and lap your friends.",
  unknown: "In 60 seconds, you'll never have to guess again.",
};

const SLIDE_COUNT = 7;
const CAP_GOAL_OZ = 100;
const CAP_POUR_OZ = 25;

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-[11px] text-slate-500 underline decoration-slate-700 underline-offset-2 hover:text-slate-300"
    >
      {children}
    </a>
  );
}

function CountUp({ to, duration = 1400 }: { to: number; duration?: number }) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let frame = 0;
    const start = performance.now();

    function tick(now: number) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(eased * to));
      if (progress < 1) frame = requestAnimationFrame(tick);
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, duration]);

  return <>{value}</>;
}

export default function WelcomePage() {
  const [slide, setSlide] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [revealed, setRevealed] = useState<number[]>([]);
  const [capOz, setCapOz] = useState(0);
  const [ripples, setRipples] = useState<number[]>([]);
  const touchStartX = useRef<number | null>(null);

  const canAdvance =
    (slide !== 0 || answer !== null) && (slide !== 4 || capOz > 0);

  const next = useCallback(() => {
    if (!canAdvance) return;
    setSlide((current) => Math.min(current + 1, SLIDE_COUNT - 1));
  }, [canAdvance]);

  const back = useCallback(() => {
    setSlide((current) => Math.max(current - 1, 0));
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") back();
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back]);

  function markSeen() {
    try {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, "1");
    } catch {
      // Private mode or storage disabled: onboarding just shows again.
    }
  }

  function pickAnswer(value: Answer) {
    setAnswer(value);
    window.setTimeout(() => setSlide(1), 1100);
  }

  function tapCap() {
    const id = Date.now();
    setRipples((current) => [...current, id]);
    window.setTimeout(
      () => setRipples((current) => current.filter((ripple) => ripple !== id)),
      900,
    );
    setCapOz((current) => Math.min(current + CAP_POUR_OZ, CAP_GOAL_OZ));
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate?.(30);
    }
  }

  const capPercent = Math.round((capOz / CAP_GOAL_OZ) * 100);
  const ringCircumference = 2 * Math.PI * 88;

  return (
    <main
      className="relative flex min-h-screen flex-col overflow-hidden bg-[#0b0e13] text-slate-100"
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0].clientX;
      }}
      onTouchEnd={(event) => {
        if (touchStartX.current === null) return;
        const delta = event.changedTouches[0].clientX - touchStartX.current;
        if (delta < -60) next();
        if (delta > 60) back();
        touchStartX.current = null;
      }}
    >
      <style>{`
        @keyframes tally-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
        @keyframes tally-ripple { from { transform: scale(0.6); opacity: 0.7; } to { transform: scale(2.6); opacity: 0; } }
        @keyframes tally-wave { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        @keyframes tally-strike { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes tally-pop { 0% { transform: scale(0.8); opacity: 0; } 60% { transform: scale(1.08); opacity: 1; } 100% { transform: scale(1); } }
        @keyframes tally-bar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .tally-rise { animation: tally-rise 0.6s cubic-bezier(.2,.7,.2,1) both; }
        .tally-pop { animation: tally-pop 0.5s cubic-bezier(.2,.7,.2,1) both; }
        @media (prefers-reduced-motion: reduce) {
          .tally-rise, .tally-pop, .tally-anim { animation: none !important; }
        }
      `}</style>

      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(34,211,238,0.18),_transparent_45%)]" />

      {/* Story-style progress bars */}
      <header className="relative z-10 mx-auto w-full max-w-xl px-5 pt-5">
        <div className="flex gap-1.5">
          {Array.from({ length: SLIDE_COUNT }, (_, index) => (
            <div key={index} className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-cyan-300 transition-all duration-500"
                style={{ width: index <= slide ? "100%" : "0%" }}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="font-semibold uppercase tracking-[0.22em] text-cyan-300/90">Tally</span>
          <Link
            href="/login?mode=signup"
            onClick={markSeen}
            className="text-slate-400 transition hover:text-white"
          >
            Skip
          </Link>
        </div>
      </header>

      <section
        key={slide}
        className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-8"
        aria-live="polite"
      >
        {slide === 0 && (
          <div>
            <p className="tally-rise text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300/80">
              Quick question
            </p>
            <h1 className="tally-rise mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl" style={{ animationDelay: "80ms" }}>
              How much water have you had today?
            </h1>
            <div className="mt-8 grid gap-3">
              {answers.map((option, index) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => pickAnswer(option.value)}
                  disabled={answer !== null}
                  className={`tally-rise rounded-2xl border px-5 py-4 text-left text-lg font-medium transition ${
                    answer === option.value
                      ? "border-cyan-300 bg-cyan-300/15 text-white"
                      : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-cyan-300/60 hover:bg-white/[0.06]"
                  } disabled:cursor-default`}
                  style={{ animationDelay: `${160 + index * 70}ms` }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {answer && (
              <p className="tally-pop mt-6 text-lg text-cyan-200">{answerReplies[answer]}</p>
            )}
          </div>
        )}

        {slide === 1 && (
          <div className="grid items-center gap-8 sm:grid-cols-[1fr_auto]">
            <div>
              <p className="tally-rise text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300/80">
                Here&apos;s the reality
              </p>
              <p className="tally-rise mt-4 text-7xl font-bold tracking-tight text-white sm:text-8xl">
                <CountUp to={44} /> <span className="text-4xl text-cyan-300">oz</span>
              </p>
              <h2 className="tally-rise mt-4 text-2xl font-semibold leading-snug text-slate-100" style={{ animationDelay: "120ms" }}>
                That&apos;s all the plain water the average American adult drinks in a day.
              </h2>
              <p className="tally-rise mt-3 text-slate-400" style={{ animationDelay: "220ms" }}>
                Less than two 25 oz bottles. For the whole day.
              </p>
              <div className="mt-5">
                <Source href="https://www.cdc.gov/nutrition/php/data-research/fast-facts-water-consumption.html">
                  CDC, NHANES 2015-2018
                </Source>
              </div>
            </div>
            {/* Bottle filling to 44% */}
            <div className="tally-rise mx-auto h-64 w-28 overflow-hidden rounded-[2.5rem] border-2 border-white/20 bg-white/[0.03] p-1.5" style={{ animationDelay: "200ms" }}>
              <div className="relative flex h-full flex-col justify-end overflow-hidden rounded-[2.1rem]">
                <div
                  className="relative bg-gradient-to-t from-cyan-500 to-cyan-300 transition-[height] duration-[1400ms] ease-out"
                  style={{ height: "44%" }}
                >
                  <div className="tally-anim absolute -top-2 left-0 h-4 w-[200%] rounded-[50%] bg-cyan-200/70" style={{ animation: "tally-wave 2.4s linear infinite" }} />
                </div>
              </div>
            </div>
          </div>
        )}

        {slide === 2 && (
          <div>
            <p className="tally-rise text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300/80">
              Why it matters
            </p>
            <h2 className="tally-rise mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              Run just 1-2% low, and you feel it.
            </h2>
            <p className="tally-rise mt-3 text-slate-400" style={{ animationDelay: "100ms" }}>
              Tap each card.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                { front: "Energy", back: "Fatigue goes up, vigor goes down." },
                { front: "Mood", back: "More tension and anxiety." },
                { front: "Focus", back: "Harder to concentrate, more headaches." },
              ].map((card, index) => {
                const isOpen = revealed.includes(index);
                return (
                  <button
                    key={card.front}
                    type="button"
                    onClick={() =>
                      setRevealed((current) =>
                        current.includes(index) ? current : [...current, index],
                      )
                    }
                    className={`tally-rise min-h-32 rounded-2xl border p-5 text-left transition ${
                      isOpen
                        ? "border-red-300/30 bg-red-400/10"
                        : "border-white/10 bg-white/[0.04] hover:border-cyan-300/60"
                    }`}
                    style={{ animationDelay: `${180 + index * 90}ms` }}
                  >
                    <span className="text-xl font-semibold text-white">{card.front}</span>
                    <span className={`mt-2 block text-sm ${isOpen ? "tally-pop text-red-200" : "text-slate-500"}`}>
                      {isOpen ? card.back : "Tap to reveal"}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1">
              <Source href="https://pubmed.ncbi.nlm.nih.gov/21736786/">Ganio et al., Br J Nutr 2011</Source>
              <Source href="https://pubmed.ncbi.nlm.nih.gov/22190027/">Armstrong et al., J Nutr 2012</Source>
            </div>
          </div>
        )}

        {slide === 3 && (
          <div>
            <p className="tally-rise text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300/80">
              So why don&apos;t we track it?
            </p>
            <h2 className="tally-rise mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              Because logging water is a chore.
            </h2>
            <ul className="mt-8 grid gap-3">
              {[
                "Unlock phone",
                "Find the app",
                "Pick a cup size",
                "Type 16.9... or was it 20?",
                "Hit save",
                "Forget completely by lunch",
              ].map((step, index) => (
                <li
                  key={step}
                  className="tally-rise relative w-fit rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-slate-300"
                  style={{ animationDelay: `${150 + index * 180}ms` }}
                >
                  {step}
                  <span
                    className="tally-anim absolute inset-x-3 top-1/2 h-0.5 origin-left bg-red-300/80"
                    style={{
                      animation: `tally-strike 0.35s ease-out ${1400 + index * 120}ms both`,
                    }}
                  />
                </li>
              ))}
            </ul>
            <p className="tally-rise mt-6 text-lg text-slate-300" style={{ animationDelay: "2200ms" }}>
              No wonder nobody keeps it up.
            </p>
          </div>
        )}

        {slide === 4 && (
          <div className="text-center">
            <p className="tally-rise text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300/80">
              Meet Tally
            </p>
            <h2 className="tally-rise mt-3 text-5xl font-bold tracking-tight text-white sm:text-6xl">
              Sip. Tap. Track.
            </h2>
            <p className="tally-rise mt-3 text-slate-400" style={{ animationDelay: "100ms" }}>
              {capOz === 0
                ? "Tap the cap. Go on, try it."
                : capOz < CAP_GOAL_OZ
                  ? "That's it. One tap, logged. Keep going."
                  : "Goal crushed. That's a whole day, done in four taps."}
            </p>

            <div className="relative mx-auto mt-8 h-56 w-56">
              <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full -rotate-90">
                <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" />
                <circle
                  cx="100"
                  cy="100"
                  r="88"
                  fill="none"
                  stroke={capOz >= CAP_GOAL_OZ ? "#6ee7b7" : "#67e8f9"}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - capPercent / 100)}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <button
                type="button"
                onClick={tapCap}
                aria-label={`Tap the cap to log ${CAP_POUR_OZ} ounces`}
                className="absolute inset-8 flex flex-col items-center justify-center rounded-full bg-gradient-to-b from-cyan-300 to-cyan-500 text-[#071015] shadow-[0_0_60px_rgba(34,211,238,0.35)] transition active:scale-95"
              >
                {ripples.map((id) => (
                  <span
                    key={id}
                    className="tally-anim pointer-events-none absolute inset-0 rounded-full border-2 border-cyan-200"
                    style={{ animation: "tally-ripple 0.9s ease-out forwards" }}
                  />
                ))}
                <span className="text-4xl font-bold">{capOz}</span>
                <span className="text-sm font-semibold">/ {CAP_GOAL_OZ} oz</span>
              </button>
            </div>

            <p className="tally-rise mx-auto mt-8 max-w-sm text-slate-300" style={{ animationDelay: "200ms" }}>
              Stick a Tally chip on your bottle. Every refill is one tap of your phone. No typing, no menus.
            </p>
          </div>
        )}

        {slide === 5 && (
          <div>
            <p className="tally-rise text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300/80">
              And it keeps you going
            </p>
            <h2 className="tally-rise mt-3 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              Stay on pace. Bring your crew.
            </h2>

            <div className="tally-rise mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5" style={{ animationDelay: "150ms" }}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-300">Your pace, 2:00 PM</span>
                <span className="font-semibold text-emerald-300">6 oz ahead</span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/10">
                <div
                  className="tally-anim h-full origin-left rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300"
                  style={{ width: "62%", animation: "tally-bar 1s ease-out 300ms both" }}
                />
              </div>
            </div>

            <div className="tally-rise mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5" style={{ animationDelay: "300ms" }}>
              <p className="text-sm font-medium text-slate-300">This week&apos;s leaderboard</p>
              <div className="mt-4 grid gap-3">
                {[
                  { name: "You", oz: 612, width: 100, highlight: true },
                  { name: "Sam", oz: 548, width: 89 },
                  { name: "Priya", oz: 497, width: 81 },
                ].map((row, index) => (
                  <div key={row.name} className="grid grid-cols-[4rem_1fr_3.5rem] items-center gap-3 text-sm">
                    <span className={row.highlight ? "font-semibold text-cyan-200" : "text-slate-400"}>{row.name}</span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`tally-anim h-full origin-left rounded-full ${row.highlight ? "bg-cyan-300" : "bg-slate-500"}`}
                        style={{ width: `${row.width}%`, animation: `tally-bar 0.9s ease-out ${500 + index * 150}ms both` }}
                      />
                    </div>
                    <span className="text-right text-slate-300">{row.oz} oz</span>
                  </div>
                ))}
              </div>
            </div>
            <p className="tally-rise mt-5 text-slate-400" style={{ animationDelay: "500ms" }}>
              A daily plan built around your wake-up and bedtime, streaks and achievements, and friends who keep you honest.
            </p>
          </div>
        )}

        {slide === 6 && (
          <div className="text-center">
            <div className="tally-pop mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-cyan-300/15 text-4xl">
              <svg viewBox="0 0 24 24" className="h-10 w-10 fill-cyan-300" aria-hidden="true">
                <path d="M12 2.5c-.3 0-.6.2-.8.4C9.6 5 5 10.9 5 14.8 5 18.8 8.1 22 12 22s7-3.2 7-7.2c0-3.9-4.6-9.8-6.2-11.9-.2-.2-.5-.4-.8-.4Z" />
              </svg>
            </div>
            <h2 className="tally-rise mt-6 text-5xl font-bold tracking-tight text-white sm:text-6xl">
              Ready to fill the tank?
            </h2>
            <p className="tally-rise mx-auto mt-4 max-w-md text-xl text-cyan-100" style={{ animationDelay: "120ms" }}>
              {answer ? finalLines[answer] : finalLines.unknown}
            </p>
            <Link
              href="/login?mode=signup"
              onClick={markSeen}
              className="tally-rise mt-10 inline-block rounded-2xl bg-cyan-300 px-10 py-4 text-lg font-bold text-[#071015] shadow-[0_0_50px_rgba(34,211,238,0.35)] transition hover:scale-[1.03] hover:bg-cyan-200"
              style={{ animationDelay: "240ms" }}
            >
              Create my account
            </Link>
            <p className="tally-rise mt-5 text-sm text-slate-500" style={{ animationDelay: "320ms" }}>
              Takes under a minute. Already have one?{" "}
              <Link href="/login" onClick={markSeen} className="text-cyan-300 hover:text-cyan-200">
                Log in
              </Link>
            </p>
          </div>
        )}
      </section>

      {slide < SLIDE_COUNT - 1 && (
        <footer className="relative z-10 mx-auto flex w-full max-w-xl items-center justify-between px-6 pb-8">
          <button
            type="button"
            onClick={back}
            disabled={slide === 0}
            className="rounded-xl px-4 py-3 text-slate-400 transition hover:text-white disabled:invisible"
          >
            Back
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!canAdvance}
            className="rounded-xl bg-white/10 px-6 py-3 font-semibold text-white transition hover:bg-white/15 disabled:opacity-30"
          >
            {slide === 0 && !answer ? "Pick one" : slide === 4 && capOz === 0 ? "Tap the cap first" : "Next"}
          </button>
        </footer>
      )}
    </main>
  );
}
