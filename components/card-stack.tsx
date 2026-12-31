"use client";

import { animate, motion, type MotionValue, type PanInfo, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { isTourOpen, useTourTarget } from "@/components/app-tour";
import { haptic } from "@/components/ui";

export type StackCard = { key: string; name: string; node: ReactNode };

const EASE = [0.32, 0.72, 0, 1] as const;
const HINTED = "fathom.stack.hinted";
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** A small deck of cards, one showing at a time. Swipe left for the next and right for the one before; it loops.
 *  The dots do the same for VoiceOver, keyboards and a mouse. Needs at least three cards. */
export function CardStack({ cards, label, tour, className = "" }: { cards: StackCard[]; label: string; /** Name the app tour finds it by. */ tour?: string; className?: string }) {
  const n = cards.length;
  const box = useRef<HTMLDivElement>(null);
  // Where the deck is, in cards. Whole numbers are at rest; a swipe moves it with the finger.
  const pos = useMotionValue(0);
  const [index, setIndex] = useState(0);
  useMotionValueEvent(pos, "change", (v) => setIndex(mod(Math.round(v), n)));
  const reduce = useReducedMotion();
  const from = useRef(0), swiped = useRef(false), moving = useRef<{ stop: () => void } | null>(null);
  const settle = (to: number) => { moving.current?.stop(); moving.current = animate(pos, to, { duration: reduce ? 0 : 0.38, ease: EASE }); };
  const noHint = () => { try { localStorage.setItem(HINTED, "1"); } catch { /* storage disabled */ } };

  const onPan = (_: PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 6) swiped.current = true;
    const w = box.current?.offsetWidth || 1;
    pos.set(from.current - Math.max(-1, Math.min(1, info.offset.x / w)));
  };
  const onPanEnd = (_: PointerEvent, info: PanInfo) => {
    const w = box.current?.offsetWidth || 1, x = info.offset.x, start = Math.round(from.current);
    const go = Math.abs(x) > w * 0.2 || (Math.abs(info.velocity.x) > 350 && Math.abs(x) > 12) ? -Math.sign(x) : 0;
    if (go) { haptic(6); noHint(); }
    settle(start + go);
  };
  /** The short way round to card i. */
  const show = (i: number) => {
    const at = Math.round(pos.get());
    let d = mod(i - at, n);
    if (d > n / 2) d -= n;
    noHint(); settle(at + d);
  };

  // The app tour talks about the first card, so bring it to the front.
  const tourAt = useTourTarget();
  const toured = !!tour && tourAt === tour;
  useEffect(() => { if (toured) pos.set(0); }, [toured, pos]);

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
        <span aria-hidden className="absolute inset-x-6 -bottom-3 top-3 z-[-2] rounded-[20px] border border-line bg-[#e9e9f0]" />
        <span aria-hidden className="absolute inset-x-3 -bottom-1.5 top-1.5 z-[-1] rounded-[20px] border border-line bg-[#f4f4f8]" />
        {cards.map((c, i) => <Layer key={c.key} i={i} n={n} pos={pos} front={i === index} name={c.name}>{c.node}</Layer>)}
      </motion.div>
      <div className="-mb-2 flex justify-center">
        {cards.map((c, i) => (
          <button key={c.key} type="button" onClick={() => show(i)} aria-label={`Show ${c.name.toLowerCase()}`} aria-current={i === index} className="grid h-7 w-7 place-items-center">
            <span className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-4 bg-hydro" : "w-1.5 bg-ink/25"}`} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** One card. `d` is how far down the deck it is: 0 on top, 1 next, and from 0 to -1 it's sliding off to the left. */
function Layer({ i, n, pos, front, name, children }: { i: number; n: number; pos: MotionValue<number>; front: boolean; name: string; children: ReactNode }) {
  const d = useTransform(pos, (p) => { const v = mod(i - p, n); return v > n - 1 ? v - n : v; });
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
