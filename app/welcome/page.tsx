"use client";

// The welcome "hype video". Plays once on a fixed timeline locked to the soundtrack (the audio clock
// drives the picture), with beat-synced haptics, push transitions in every direction, and a Skip
// button that jumps straight to the end card. No tap-through.

import { track } from "@/lib/analytics";
import { FathomMark } from "@/components/fathom-logo";
import { AnimatePresence, MotionConfig, motion, useAnimate } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FINALE_BEAT, Finale, SHOTS, hype, setHypeClock, type Dir } from "@/components/onboarding/hype";
import { BEAT, DROP_END, HAPTICS, TOTAL_BEATS, renderTrack } from "@/lib/hype-music";
import { haptic, setSoundEnabled, sfx, soundEnabled } from "@/lib/feedback";
import { ONBOARDING_SEEN_KEY } from "@/lib/onboarding";

/** Halfway through, the video waits for one tap (keeps the screen awake and the viewer engaged). */
const PAUSE_BEAT = 60.75;
const LOOKAHEAD = 0.12; // seconds: visuals lead audio slightly so springs land on the beat
const offset = (d: Dir, sign: 1 | -1) =>
  d === "left" ? { x: `${-100 * sign}%` } : d === "right" ? { x: `${100 * sign}%` } : d === "up" ? { y: `${100 * sign}%` } : d === "down" ? { y: `${-100 * sign}%` } : { scale: sign === 1 ? 1.8 : 0.6, opacity: 0 };

type Mode = "gate" | "playing" | "end";

export default function WelcomePage() {
  const [mode, setMode] = useState<Mode>("gate");
  const [beat, setBeat] = useState(-1);
  const [sound, setSound] = useState(true);
  const [stage, animateStage] = useAnimate();
  const audio = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode; gain: GainNode } | null>(null);
  const clock = useRef<{ t0: number; perf: boolean }>({ t0: 0, perf: false });
  const raf = useRef(0);
  const lastHaptic = useRef(-1);
  const [waiting, setWaiting] = useState(false);
  const pause = useRef<{ done: boolean; active: boolean; at: number }>({ done: false, active: false, at: 0 });
  const wake = useRef<{ release: () => Promise<void> } | null>(null);

  const keepAwake = useCallback(async () => {
    try { wake.current = await (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen") ?? null; } catch { /* unsupported or denied */ }
  }, []);
  const releaseAwake = useCallback(() => { void wake.current?.release().catch(() => {}); wake.current = null; }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved preference after mount
  useEffect(() => { setSound(soundEnabled()); void renderTrack(); }, []);

  const now = useCallback(() => {
    const c = clock.current;
    return c.perf || !audio.current ? (performance.now() / 1000 - c.t0) : audio.current.ctx.currentTime - c.t0;
  }, []);

  // Real footage in the tap shot follows the same clock as the music.
  useEffect(() => { setHypeClock(now); }, [now]);

  // Warm up the tap footage so it's ready by the drop.
  useEffect(() => {
    const v = document.createElement("video");
    v.preload = "auto"; v.muted = true; v.src = "/intro/tap-real.mp4"; v.load();
  }, []);

  const stopAudio = useCallback(() => {
    cancelAnimationFrame(raf.current);
    const a = audio.current;
    if (a) { try { a.src.stop(); } catch { /* already stopped */ } void a.ctx.close(); audio.current = null; }
    try { navigator.vibrate?.(0); } catch { /* unsupported */ }
    releaseAwake();
  }, [releaseAwake]);


  async function play() {
    track("intro_started");
    haptic(15);
    lastHaptic.current = -1;
    pause.current = { done: false, active: false, at: 0 };
    setWaiting(false);
    void keepAwake();
    setBeat(-1);
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const buffer = await renderTrack();
    if (AC && buffer) {
      // Music should play even with the ringer switch on silent, like any video.
      try { (navigator as unknown as { audioSession?: { type: string } }).audioSession!.type = "playback"; } catch { /* unsupported */ }
      const ctx = new AC();
      await ctx.resume();
      const gain = ctx.createGain(); gain.gain.value = sound ? 1 : 0; gain.connect(ctx.destination);
      const src = ctx.createBufferSource(); src.buffer = buffer; src.connect(gain);
      const at = ctx.currentTime + 0.08;
      src.start(at);
      audio.current = { ctx, src, gain };
      clock.current = { t0: at, perf: false };
    } else {
      clock.current = { t0: performance.now() / 1000, perf: true };
    }
    setMode("playing");
    const loop = () => {
      const p = pause.current;
      if (p.active) { raf.current = requestAnimationFrame(loop); return; }
      if (!p.done && now() / BEAT >= PAUSE_BEAT) {
        p.active = true; p.at = performance.now() / 1000;
        const a = audio.current;
        if (a) { a.gain.gain.setTargetAtTime(0, a.ctx.currentTime, 0.04); setTimeout(() => { if (pause.current.active) void a.ctx.suspend(); }, 160); }
        setWaiting(true);
        haptic([20, 60, 20]);
        raf.current = requestAnimationFrame(loop);
        return;
      }
      const t = now() + LOOKAHEAD;
      const b = Math.floor((t / BEAT) * 2) / 2;
      setBeat((prev) => (prev === b ? prev : b));
      const real = now() / BEAT;
      for (const h of HAPTICS) if (h.beat > lastHaptic.current && h.beat <= real) { haptic(h.pattern); lastHaptic.current = h.beat; }
      if (b >= FINALE_BEAT) { setMode((m) => { if (m !== "end") track("intro_completed"); return "end"; }); }
      if (real < TOTAL_BEATS + 4) raf.current = requestAnimationFrame(loop);
      else stopAudio();
    };
    raf.current = requestAnimationFrame(loop);
  }

  function resumeFromTap() {
    const p = pause.current;
    if (!p.active) return;
    haptic([30, 30, 50]);
    sfx("success");
    void keepAwake(); // re-acquire in case iOS dropped it
    const a = audio.current;
    if (a) {
      void a.ctx.resume().then(() => a.gain.gain.setTargetAtTime(sound ? 1 : 0, a.ctx.currentTime, 0.06));
    } else {
      clock.current.t0 += performance.now() / 1000 - p.at;
    }
    p.active = false; p.done = true;
    setWaiting(false);
  }

  function markSeen() {
    try { window.localStorage.setItem(ONBOARDING_SEEN_KEY, "1"); } catch { /* storage disabled */ }
  }

  function skip() {
    track("intro_skipped", { at_beat: Math.round(beat) });
    stopAudio();
    pause.current.active = false;
    setWaiting(false);
    markSeen();
    setMode("end");
    sfx("success");
    haptic([40, 40, 60]);
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    setSoundEnabled(next);
    const a = audio.current;
    if (a) a.gain.gain.setTargetAtTime(next ? 1 : 0, a.ctx.currentTime, 0.05);
  }

  // Pause with the tab: suspending the audio clock freezes the picture too.
  useEffect(() => {
    function onVis() {
      const a = audio.current;
      if (!a) return;
      if (document.hidden) { void a.ctx.suspend(); releaseAwake(); }
      else { void keepAwake(); if (!pause.current.active) void a.ctx.resume(); }
    }
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); stopAudio(); };
  }, [stopAudio, keepAwake, releaseAwake]);

  useEffect(() => {
    if (mode === "end") markSeen();
  }, [mode]);

  // Camera kick on every beat of the drop; bigger on the downbeat.
  const whole = Math.floor(beat);
  useEffect(() => {
    if (mode !== "playing" || !stage.current || beat !== whole) return;
    const drop = whole >= 40 && whole < DROP_END;
    const build = whole >= 12 && whole < 36;
    if (!drop && !build) return;
    const s = whole % 4 === 0 ? (drop ? 1.045 : 1.025) : drop ? 1.018 : 1.008;
    void animateStage(stage.current, { scale: [s, 1] }, { duration: 0.28, ease: [0.2, 0.8, 0.3, 1] });
  }, [whole, beat, mode, stage, animateStage]);

  const shotIndex = (() => { let i = 0; SHOTS.forEach((s, k) => { if (beat >= s.start) i = k; }); return i; })();
  const shot = SHOTS[shotIndex];
  const flash = mode === "playing" && beat === whole && whole >= 40 && whole < DROP_END;
  const progress = Math.max(0, Math.min(1, beat / FINALE_BEAT));

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative h-[100dvh] w-full overflow-hidden bg-[#f3eff8] text-ink select-none">
        {/* Background color for the current shot */}
        <motion.div className="absolute inset-0" animate={{ backgroundColor: mode === "playing" ? shot.bg : "#f3eff8" }} transition={{ duration: 0.25 }} />
        {mode !== "playing" && <div aria-hidden className="absolute inset-0 bg-[url(/bg-lake-v2.jpg)] bg-cover bg-top" />}
        {mode !== "playing" && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-[#f3eff8]/90 via-[#f3eff8]/55 to-transparent" />}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[url(/bg-lake-v2.jpg)] bg-cover bg-top opacity-[0.18] mix-blend-multiply" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07] mix-blend-overlay [background-image:radial-gradient(rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:3px_3px]" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(120,110,160,0.18))]" />

        <div ref={stage} className="relative z-10 mx-auto h-full max-w-md">
          {mode === "gate" && <Gate onPlay={play} />}

          {mode === "playing" && (
            <AnimatePresence initial={false} custom={shot.from}>
              <motion.section key={shot.id} custom={shot.from} className="absolute inset-0 pt-[max(env(safe-area-inset-top),56px)] pb-8"
                variants={{
                  enter: (d: Dir) => ({ ...offset(d, 1), filter: "blur(6px)" }),
                  center: { x: 0, y: 0, scale: 1, opacity: 1, filter: "blur(0px)" },
                  exit: (d: Dir) => ({ ...offset(d, -1), filter: "blur(6px)" }),
                }}
                initial="enter" animate="center" exit="exit"
                transition={{ duration: 0.38, ease: [0.83, 0, 0.17, 1] }}>
                <shot.Component b={beat - shot.start} />
              </motion.section>
            </AnimatePresence>
          )}

          {mode === "end" && (
            <motion.section className="absolute inset-0 pt-[max(env(safe-area-inset-top),56px)] pb-[max(env(safe-area-inset-bottom),24px)]"
              initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.4, ease: [0.2, 0.9, 0.3, 1] }}>
              <Finale onFinish={markSeen} onReplay={() => { setMode("gate"); }} />
            </motion.section>
          )}
        </div>

        {/* Beat flash */}
        <AnimatePresence>
          {flash && <motion.div key={whole} className="pointer-events-none absolute inset-0 z-20 bg-white" initial={{ opacity: whole % 4 === 0 ? 0.14 : 0.06 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} />}
        </AnimatePresence>

        {/* Midpoint interaction: one tap to keep going */}
        <AnimatePresence>
          {waiting && (
            <motion.button key="tap-to-continue" type="button" onClick={resumeFromTap} aria-label="Tap to keep going"
              className="absolute inset-0 z-[25] flex flex-col items-center justify-center bg-[#f3eff8]/70 px-8 text-center backdrop-blur-md"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.08 }} transition={{ duration: 0.25 }}>
              <p className="caps text-[12px] text-hydro">Your turn</p>
              <p className={`${hype} mt-3 text-[clamp(44px,14vw,96px)] text-ink`}>Tap the drop</p>
              <span className="relative mt-10 grid h-28 w-28 place-items-center rounded-full bg-white/85 shadow-[0_20px_60px_rgba(58,127,179,0.35)]">
                <motion.span className="absolute inset-0 rounded-full border-2 border-hydro/60" animate={{ scale: [1, 1.6], opacity: [0.8, 0] }} transition={{ duration: 1.3, repeat: Infinity }} />
                <motion.span animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 0.9, repeat: Infinity }}><FathomMark size={64} color="var(--hydro)" /></motion.span>
              </span>
              <p className="mt-8 max-w-[260px] text-[15px] font-medium text-ink-2">That&apos;s how easy logging is. Tap to see the rest.</p>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Chrome: progress, sound, skip */}
        {mode === "playing" && (
          <div className="absolute inset-x-0 top-0 z-30 mx-auto max-w-md px-4 pt-[max(env(safe-area-inset-top),12px)]">
            <div className="h-[3px] overflow-hidden rounded-full bg-ink/15"><div className="h-full bg-ink/70" style={{ width: `${progress * 100}%` }} /></div>
            <div className="mt-3 flex items-center justify-between">
              <button type="button" onClick={toggleSound} aria-label={sound ? "Mute music" : "Turn music on"}
                className="grid h-9 w-9 place-items-center rounded-full bg-white/60 text-ink-2 backdrop-blur hover:text-ink">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M11 5 6 9H3v6h3l5 4V5z" />
                  {sound ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="m16 9 5 6M21 9l-5 6" />}
                </svg>
              </button>
              <button type="button" onClick={skip} className="rounded-full bg-white/60 px-4 py-2 text-sm font-bold text-ink backdrop-blur hover:text-ink">Skip</button>
            </div>
          </div>
        )}
      </main>
    </MotionConfig>
  );
}

function Gate({ onPlay }: { onPlay: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}
        className="flex h-20 w-20 items-center justify-center rounded-[26px] border border-white/70 bg-white/80 shadow-[0_20px_60px_rgba(58,127,179,0.3)] backdrop-blur">
        <FathomMark size={56} color="var(--hydro)" />
      </motion.div>
      <p className={`${hype} mt-6 text-[clamp(56px,18vw,110px)] normal-case`}>fathom</p>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); onPlay(); }}
        className="group relative mt-10 grid h-24 w-24 place-items-center rounded-full bg-ink text-white shadow-[0_16px_50px_rgba(35,38,58,0.3)] transition active:scale-95">
        <motion.span className="absolute inset-0 rounded-full border-2 border-ink/60" animate={{ scale: [1, 1.5], opacity: [0.7, 0] }} transition={{ duration: 1.4, repeat: Infinity }} />
        <svg width="34" height="34" viewBox="0 0 24 24" className="ml-1 fill-current" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>
        <span className="sr-only">Play intro</span>
      </button>
      <p className="mt-6 text-sm font-semibold text-ink-2">Sound on. About a minute.</p>
    </div>
  );
}
