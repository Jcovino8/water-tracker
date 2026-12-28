"use client";

import { AnimatePresence, MotionConfig, animate, motion, useMotionValue, useTransform, type MotionValue } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { Aurora, display } from "@/components/onboarding/fx";
import {
  BrainFog,
  ColdOpen,
  Crew,
  Progress,
  Finale,
  NotificationHell,
  PourCheck,
  Reality,
  TapTheCap,
  type OnboardingData,
  type SceneProps,
} from "@/components/onboarding/scenes";
import { ONBOARDING_SEEN_KEY } from "@/lib/onboarding";

type Scene = {
  id: string;
  Component: ComponentType<SceneProps>;
  /** Seconds before auto-advancing. Omit for interactive scenes. */
  duration?: number;
  aurora: [string, string, string];
};

const SCENES: Scene[] = [
  { id: "cold-open", Component: ColdOpen, duration: 5.5, aurora: ["#0e7490", "#1e3a8a", "#155e75"] },
  { id: "pour", Component: PourCheck, aurora: ["#0891b2", "#1d4ed8", "#0f766e"] },
  { id: "reality", Component: Reality, duration: 7.5, aurora: ["#9f1239", "#0e7490", "#4c1d95"] },
  { id: "fog", Component: BrainFog, aurora: ["#7f1d1d", "#4c1d95", "#1e293b"] },
  { id: "nags", Component: NotificationHell, aurora: ["#9a3412", "#831843", "#1e293b"] },
  { id: "cap", Component: TapTheCap, aurora: ["#0891b2", "#0d9488", "#1d4ed8"] },
  { id: "progress", Component: Progress, duration: 8, aurora: ["#047857", "#7e22ce", "#0e7490"] },
  { id: "crew", Component: Crew, duration: 7, aurora: ["#a16207", "#7e22ce", "#0e7490"] },
  { id: "finale", Component: Finale, aurora: ["#06b6d4", "#10b981", "#3b82f6"] },
];

function ProgressSegment({ state, progress }: { state: "done" | "active" | "todo"; progress: MotionValue<number> }) {
  const width = useTransform(progress, (value) => `${value * 100}%`);
  return (
    <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
      {state === "done" && <div className="h-full w-full bg-white" />}
      {state === "active" && <motion.div className="h-full bg-white" style={{ width }} />}
    </div>
  );
}

export default function WelcomePage() {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [data, setData] = useState<OnboardingData>({ ozToday: 0 });
  const progress = useMotionValue(0);
  const controlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  const scene = SCENES[index];
  const isLast = index === SCENES.length - 1;
  const canAdvance = scene.duration !== undefined || ready[scene.id];

  const go = useCallback(
    (delta: number) => {
      setIndex((current) => {
        const next = Math.max(0, Math.min(current + delta, SCENES.length - 1));
        if (next !== current) setDirection(delta);
        return next;
      });
    },
    [],
  );

  const next = useCallback(() => {
    if (canAdvance) go(1);
  }, [canAdvance, go]);

  // Drive the story timer for passive scenes.
  useEffect(() => {
    controlsRef.current?.stop();
    progress.set(0);

    if (scene.duration === undefined) {
      if (index === SCENES.length - 1) animate(progress, 1, { duration: 0.6 });
      return;
    }

    const controls = animate(progress, 1, {
      duration: scene.duration,
      ease: "linear",
      onComplete: () => go(1),
    });
    controlsRef.current = controls;
    return () => controls.stop();
  }, [index, scene.duration, progress, go]);

  const markReady = useCallback(() => {
    setReady((current) => ({ ...current, [scene.id]: true }));
    if (scene.duration === undefined) animate(progress, 1, { duration: 0.5 });
    if (scene.id === "pour") go(1);
  }, [scene.id, scene.duration, progress, go]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") go(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, go]);

  function markSeen() {
    try {
      window.localStorage.setItem(ONBOARDING_SEEN_KEY, "1");
    } catch {
      // Storage disabled: onboarding just shows again next time.
    }
  }

  // Instagram-style: hold anywhere to pause, tap left/right to navigate.
  function onPointerDown() {
    held.current = false;
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      controlsRef.current?.pause();
    }, 220);
  }

  function onPointerUp() {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (held.current) controlsRef.current?.play();
  }

  function onTapZone(event: React.MouseEvent<HTMLElement>) {
    if (held.current) return;
    if (scene.duration === undefined) return; // Interactive scenes own their taps.
    const ratio = event.clientX / window.innerWidth;
    if (ratio < 0.3) go(-1);
    else next();
  }

  const { Component } = scene;

  return (
    <MotionConfig reducedMotion="user">
      <main
        className="relative h-[100dvh] w-full overflow-hidden bg-[#05070a] text-white select-none"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onTapZone}
      >
        <AnimatePresence>
          <motion.div
            key={scene.id + "-aurora"}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.2 }}
          >
            <Aurora colors={scene.aurora} />
          </motion.div>
        </AnimatePresence>

        <div className="relative z-10 mx-auto flex h-full max-w-md flex-col">
          <header className="px-4 pt-[max(env(safe-area-inset-top),14px)]">
            <div className="flex gap-1">
              {SCENES.map((item, itemIndex) => (
                <ProgressSegment
                  key={item.id}
                  progress={progress}
                  state={itemIndex < index ? "done" : itemIndex === index ? "active" : "todo"}
                />
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-200 to-cyan-500">
                  <svg viewBox="0 0 24 32" className="h-4 w-3 fill-[#04131a]">
                    <path d="M12 0C9 6 2 14 2 21a10 10 0 0 0 20 0C22 14 15 6 12 0Z" />
                  </svg>
                </span>
                <span className={`${display} text-lg font-extrabold tracking-tight`}>tally</span>
              </div>
              <div className="flex items-center gap-4 text-sm font-semibold text-white/60">
                {index > 0 && !isLast && scene.duration === undefined && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      go(-1);
                    }}
                    className="hover:text-white"
                  >
                    Back
                  </button>
                )}
                {!isLast && (
                  <Link
                    href="/login?mode=signup"
                    onClick={(event) => {
                      event.stopPropagation();
                      markSeen();
                    }}
                    className="hover:text-white"
                  >
                    Skip
                  </Link>
                )}
              </div>
            </div>
          </header>

          <div className="relative flex-1">
            <AnimatePresence mode="popLayout" custom={direction} initial={false}>
              <motion.section
                key={scene.id}
                custom={direction}
                className="absolute inset-0"
                initial={{ opacity: 0, x: direction * 60, scale: 0.96, filter: "blur(10px)" }}
                animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, x: direction * -60, scale: 1.04, filter: "blur(10px)" }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                aria-live="polite"
              >
                <Component data={data} setData={setData} onDone={markReady} onNext={() => go(1)} onFinish={markSeen} />
              </motion.section>
            </AnimatePresence>
          </div>


          {scene.duration !== undefined && (
            <motion.p
              key={scene.id + "-hint"}
              className="pointer-events-none pb-[max(env(safe-area-inset-bottom),16px)] text-center text-xs font-medium text-white/40"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.5 }}
            >
              Tap to continue · Hold to pause
            </motion.p>
          )}
        </div>
      </main>
    </MotionConfig>
  );
}
