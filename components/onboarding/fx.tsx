"use client";

import { haptic as hapticOnly, sfx } from "@/lib/feedback";

import { motion, useReducedMotion } from "motion/react";
import { useMemo, type ReactNode } from "react";

export const display = "font-[family-name:var(--font-display)]";

/** Onboarding taps: vibration (iPhone too) plus a soft tick sound. */
export function haptic(pattern: number | number[] = 20) {
  hapticOnly(pattern);
  sfx("tick");
}

/** Deterministic pseudo-random so server and client render the same particles. */
export function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

/** Slow-drifting colored glow blobs behind each scene. */
export function Aurora({ colors }: { colors: [string, string, string] }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {colors.map((color, index) => (
        <motion.div
          key={index}
          className="absolute h-[70vmax] w-[70vmax] rounded-full opacity-40 blur-[90px]"
          style={{ background: color }}
          initial={{
            x: ["-30%", "40%", "0%"][index],
            y: ["-30%", "10%", "60%"][index],
          }}
          animate={{
            x: [["-30%", "10%", "-30%"], ["40%", "0%", "40%"], ["0%", "30%", "0%"]][index],
            y: [["-30%", "0%", "-30%"], ["10%", "40%", "10%"], ["60%", "30%", "60%"]][index],
            scale: [1, 1.15, 1],
          }}
          transition={{ duration: 14 + index * 3, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(5,7,10,0.75)_100%)]" />
      <div
        className="absolute inset-0 opacity-[0.07] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}

/** Rising bubbles for watery scenes. */
export function Bubbles({ count = 18, seed = 7 }: { count?: number; seed?: number }) {
  const bubbles = useMemo(() => {
    const random = seeded(seed);
    return Array.from({ length: count }, (_, index) => ({
      id: index,
      left: random() * 100,
      size: 4 + random() * 14,
      delay: random() * 6,
      duration: 6 + random() * 8,
      drift: (random() - 0.5) * 60,
    }));
  }, [count, seed]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {bubbles.map((bubble) => (
        <motion.span
          key={bubble.id}
          className="absolute bottom-[-40px] rounded-full border border-cyan-200/40 bg-cyan-200/10"
          style={{ left: `${bubble.left}%`, width: bubble.size, height: bubble.size }}
          animate={{ y: [0, -1100], x: [0, bubble.drift], opacity: [0, 0.9, 0] }}
          transition={{
            duration: bubble.duration,
            delay: bubble.delay,
            repeat: Infinity,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
}

/** One-shot confetti/droplet burst. Re-mount with a new key to fire again. */
export function Burst({
  count = 40,
  colors = ["#3a7fb3", "#7fc3a4", "#f2a7b5", "#a99be0"],
  spread = 260,
  seed = 3,
  duration = 1.6,
}: {
  count?: number;
  colors?: string[];
  spread?: number;
  seed?: number;
  duration?: number;
}) {
  const pieces = useMemo(() => {
    const random = seeded(seed);
    return Array.from({ length: count }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const distance = spread * (0.4 + random() * 0.6);
      return {
        id: index,
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance - 40,
        rotate: random() * 720 - 360,
        color: colors[index % colors.length],
        size: 6 + random() * 8,
        round: random() > 0.5,
      };
    });
  }, [count, colors, spread, seed]);
  // Reduce Motion: no confetti at all rather than pieces snapping into place (0032).
  const still = useReducedMotion();
  if (still) return null;

  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 z-20">
      {pieces.map((piece) => (
        <motion.span
          key={piece.id}
          className="absolute"
          style={{
            width: piece.size,
            height: piece.round ? piece.size : piece.size * 0.45,
            borderRadius: piece.round ? 999 : 2,
            background: piece.color,
          }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
          animate={{
            x: piece.x,
            y: [0, piece.y, piece.y + 180],
            rotate: piece.rotate,
            opacity: [1, 1, 0],
            scale: 1,
          }}
          transition={{ duration, ease: [0.15, 0.7, 0.3, 1] }}
        />
      ))}
    </div>
  );
}

/** Words that slam in one at a time. */
export function KineticLine({
  text,
  delay = 0,
  className = "",
  stagger = 0.08,
}: {
  text: string;
  delay?: number;
  className?: string;
  stagger?: number;
}) {
  return (
    <span className={className}>
      {text.split(" ").map((word, index) => (
        <span key={`${word}-${index}`} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span
            className="inline-block"
            initial={{ y: "110%", rotate: 6, opacity: 0 }}
            animate={{ y: "0%", rotate: 0, opacity: 1 }}
            transition={{ delay: delay + index * stagger, type: "spring", stiffness: 260, damping: 22 }}
          >
            {word}
            {"\u00a0"}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

export function Eyebrow({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.p
      initial={{ opacity: 0, y: 8, letterSpacing: "0.5em" }}
      animate={{ opacity: 1, y: 0, letterSpacing: "0.24em" }}
      transition={{ delay, duration: 0.7, ease: "easeOut" }}
      className="text-xs font-bold uppercase text-hydro/90"
    >
      {children}
    </motion.p>
  );
}

export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
      className="pointer-events-auto relative z-30 text-[11px] text-ink-2 underline decoration-ink/20 underline-offset-2 hover:text-ink-2"
    >
      {children}
    </a>
  );
}

/** Animated liquid surface used inside bottles and glasses. */
export function Liquid({
  level,
  colorFrom = "#22d3ee",
  colorTo = "#0891b2",
}: {
  level: number;
  colorFrom?: string;
  colorTo?: string;
}) {
  return (
    <motion.div
      className="absolute inset-x-0 bottom-0"
      animate={{ height: `${Math.max(0, Math.min(level, 1)) * 100}%` }}
      transition={{ type: "spring", stiffness: 70, damping: 16 }}
      style={{ background: `linear-gradient(to top, ${colorTo}, ${colorFrom})` }}
    >
      <svg
        className="absolute -top-[14px] left-0 h-[16px] w-[200%]"
        viewBox="0 0 400 16"
        preserveAspectRatio="none"
      >
        <motion.path
          d="M0 8 Q 25 0 50 8 T 100 8 T 150 8 T 200 8 T 250 8 T 300 8 T 350 8 T 400 8 V16 H0 Z"
          fill={colorFrom}
          animate={{ x: [0, -200] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }}
        />
      </svg>
      <div className="absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-white/30 to-transparent" />
    </motion.div>
  );
}
