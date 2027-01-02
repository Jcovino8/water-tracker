"use client";

import { animate, motion, type MotionValue, type PanInfo, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { isTourOpen, useTourTarget } from "@/components/app-tour";
import { Moji } from "@/components/tallymoji";
import { haptic, Icon } from "@/components/ui";

export type StackCard = { key: string; name: string; node: ReactNode };

const EASE = [0.32, 0.72, 0, 1] as const;
const HINTED = "fathom.stack.hinted";
/** The day the whole deck was swiped through, so it stays put away until tomorrow. Cleared on sign-out (lib/coach.ts). */
const DONE = "fathom.stack.done";
const isDone = (day: string) => { try { return localStorage.getItem(DONE) === day; } catch { return false; } };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A small deck of cards, one showing at a time. Swipe left for the next and right for the one before. After the last
 *  one it says "All caught up" for the rest of the day, with a button to deal the cards again.
 *  The dots do the same for VoiceOver, keyboards and a mouse. Give it `key={day}` so a new day starts a fresh deck. */
export function CardStack({ cards, label, day, tour, className = "" }: { cards: StackCard[]; label: string; /** Today, as YYYY-MM-DD. */ day: string; /** Name the app tour finds it by. */ tour?: string; className?: string }) {
  const n = cards.length;
  const box = useRef<HTMLDivElement>(null), dots = useRef<HTMLDivElement>(null);
  // Where the deck is, in cards; n is past the last one. Whole numbers are at rest; a swipe moves it with the finger.
  const [start] = useState(() => (isDone(day) ? n : 0));
  const pos = useMotionValue(start);
  const [index, setIndex] = useState(start);
  useMotionValueEvent(pos, "change", (v) => setIndex(clamp(Math.round(v), 0, n)));
  // The sheets underneath show how many cards are left.
  const sheet1 = useTransform(pos, (p) => clamp(n - 1 - p, 0, 1)), sheet2 = useTransform(pos, (p) => clamp(n - 2 - p, 0, 1));
  const reduce = useReducedMotion();
  const from = useRef(0), swiped = useRef(false), moving = useRef<{ stop: () => void } | null>(null);
  const settle = (to: number, duration = 0.38) => {
    try { if (to === n) localStorage.setItem(DONE, day); else localStorage.removeItem(DONE); } catch { /* storage disabled */ }
    moving.current?.stop(); moving.current = animate(pos, to, { duration: reduce ? 0 : duration, ease: EASE });
  };
  const noHint = () => { try { localStorage.setItem(HINTED, "1"); } catch { /* storage disabled */ } };

  const onPan = (_: PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 6) swiped.current = true;
    const w = box.current?.offsetWidth || 1;
    const to = from.current - clamp(info.offset.x / w, -1, 1);
    pos.set(to < 0 ? to * 0.2 : to > n ? n + (to - n) * 0.2 : to); // both ends give a little, then spring back
  };
  const onPanEnd = (_: PointerEvent, info: PanInfo) => {
    const w = box.current?.offsetWidth || 1, x = info.offset.x, at = Math.round(from.current);
    const go = Math.abs(x) > w * 0.2 || (Math.abs(info.velocity.x) > 350 && Math.abs(x) > 12) ? -Math.sign(x) : 0;
    const to = clamp(at + go, 0, n);
    if (to !== at) { haptic(to === n ? 14 : 6); noHint(); }
    settle(to);
  };
  const show = (i: number) => { noHint(); settle(i); };
  /** Deal the cards again, from the first one. */
  const again = () => { haptic(10); settle(0, 0.6); dots.current?.querySelector("button")?.focus({ preventScroll: true }); };

  // The app tour talks about the first card, so bring it to the front, then put the deck back.
  const tourAt = useTourTarget();
  const toured = !!tour && tourAt === tour;
  useEffect(() => {
    if (!toured) return;
    moving.current?.stop(); pos.set(0);
    return () => pos.set(isDone(day) ? n : 0);
  }, [toured, pos, day, n]);

  // Once per device: the top card slides aside a little and back, to show there's more behind it.
  useEffect(() => {
    if (reduce) return;
    try { if (localStorage.getItem(HINTED)) return; } catch { return; }
    const t = setTimeout(() => {
      if (isTourOpen() || pos.get() !== 0) return;
      noHint();
      moving.current = animate(pos, [0, 0.16, 0], { duration: 1.1, ease: "easeInOut" });
    }, 2600);
    return () => clearTimeout(t);
  }, [pos, reduce]);
  useEffect(() => () => moving.current?.stop(), []);

  return (
    <section role="group" aria-roledescription="carousel" aria-label={label} data-tour={tour} className={className}>
      <motion.div ref={box} className="relative isolate mb-3 grid touch-pan-y select-none"
        onPointerDownCapture={() => { swiped.current = false; }}
        onPanStart={() => { moving.current?.stop(); from.current = pos.get(); }} onPan={onPan} onPanEnd={onPanEnd}
        // The end of a swipe isn't a tap on the card.
        onClickCapture={(e) => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; } }}>
        {/* The cards underneath: blank sheets whose bottom edges show. The next card's content fades in on the first one. */}
        <motion.span aria-hidden style={{ opacity: sheet2 }} className="absolute inset-x-6 -bottom-3 top-3 z-[-2] rounded-[20px] border border-line bg-[#e9e9f0]" />
        <motion.span aria-hidden style={{ opacity: sheet1 }} className="absolute inset-x-3 -bottom-1.5 top-1.5 z-[-1] rounded-[20px] border border-line bg-[#f4f4f8]" />
        {cards.map((c, i) => <Layer key={c.key} i={i} pos={pos} front={i === index} name={c.name}>{c.node}</Layer>)}
        <Layer i={n} pos={pos} front={index === n} name="All caught up">
          <div className="flex items-center gap-3 rounded-[20px] border border-line bg-surface px-4 py-3">
            <Moji name="check" size={36} className="shrink-0 max-[359px]:hidden" />
            <div className="min-w-0 flex-1">
              <p className="whitespace-nowrap text-[1rem] font-semibold leading-tight">All caught up</p>
              <p className="mt-0.5 text-[0.8125rem] text-ink-3">Back tomorrow</p>
            </div>
            <button type="button" onClick={again} className="-mr-1 flex h-11 shrink-0 items-center rounded-full bg-surface-2 px-3.5 text-[0.8125rem] font-semibold text-hydro active:scale-95">Show again</button>
          </div>
        </Layer>
      </motion.div>
      <div ref={dots} className="-mb-2 flex justify-center">
        {cards.map((c, i) => (
          <button key={c.key} type="button" onClick={() => show(i)} aria-label={`Show ${c.name.toLowerCase()}`} aria-current={i === index} className="grid h-7 w-7 place-items-center">
            <span className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-4 bg-hydro" : "w-1.5 bg-ink/25"}`} />
          </button>
        ))}
        {/* The end of the deck. */}
        <button type="button" onClick={() => show(n)} aria-label="Put the cards away" aria-current={index === n} className={`grid h-7 w-7 place-items-center transition-colors duration-300 ${index === n ? "text-hydro" : "text-ink/25"}`}>
          <Icon name="check" size={12} stroke={3.5} />
        </button>
      </div>
    </section>
  );
}

/** One card. `d` is how far down the deck it is: 0 on top, 1 next, and from 0 to -1 it's sliding off to the left. */
function Layer({ i, pos, front, name, children }: { i: number; pos: MotionValue<number>; front: boolean; name: string; children: ReactNode }) {
  const d = useTransform(pos, (p) => Math.max(-1, i - p));
  const x = useTransform(d, (v) => (v < 0 ? `${v * 108}%` : "0%"));
  const y = useTransform(d, (v) => (v > 0 ? Math.min(v, 1) * 6 : 0));
  const scale = useTransform(d, (v) => (v > 0 ? 1 - Math.min(v, 1) * 0.06 : 1));
  const opacity = useTransform(d, (v) => (v < 0 ? 1 - Math.max(0, (-v - 0.7) / 0.3) : Math.min(1, Math.max(0, 1 - v) * 2)));
  const zIndex = useTransform(d, (v) => (v < 0 ? 3 : v < 1 ? 2 : 1));
  return (
    <motion.div role="group" aria-roledescription="slide" aria-label={name} inert={!front} className="col-start-1 row-start-1 grid min-w-0" style={{ x, y, scale, opacity, zIndex }}>
      {children}
    </motion.div>
  );
}
