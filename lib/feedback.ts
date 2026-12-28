"use client";

// Tactile + audio feedback.
// - Android/Chrome: navigator.vibrate.
// - iPhone (Safari 17.4+ and Home Screen apps): Safari has no Vibration API, but toggling a native
//   <input type="checkbox" switch> plays the system haptic. We click a hidden one. Only fires during
//   a user gesture, so it's a no-op for timed animations, which is fine.
// - Sounds are synthesized with Web Audio (no files to download), soft and short, and respect the
//   iPhone silent switch via navigator.audioSession = "ambient" where supported.

const SOUND_KEY = "tally_sound";

let iosLabel: HTMLLabelElement | null = null;
function iosTick() {
  if (typeof document === "undefined") return;
  if (!iosLabel) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.id = "tally-haptic-switch";
    input.setAttribute("aria-hidden", "true");
    input.tabIndex = -1;
    input.style.cssText = "position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;left:-10px;top:-10px";
    iosLabel = document.createElement("label");
    iosLabel.htmlFor = input.id;
    iosLabel.setAttribute("aria-hidden", "true");
    iosLabel.style.cssText = input.style.cssText;
    document.body.append(input, iosLabel);
  }
  iosLabel.click();
}

const canVibrate = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
const isIOS = () => typeof navigator !== "undefined" && /iP(hone|ad|od)/.test(navigator.userAgent);

/** Vibrate with a pattern (ms on/off/on…). On iPhone, each "on" segment becomes one system tick. */
export function haptic(pattern: number | number[] = 12) {
  if (canVibrate()) { navigator.vibrate(pattern); return; }
  if (!isIOS()) return;
  const segs = Array.isArray(pattern) ? pattern : [pattern];
  let t = 0;
  segs.forEach((ms, i) => {
    if (i % 2 === 0) { if (t === 0) iosTick(); else window.setTimeout(iosTick, t); }
    t += ms;
  });
}

// ---------------------------------------------------------------- sound

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    // Don't downgrade a "playback" session (e.g. the welcome video's soundtrack): switching the iOS
    // audio session type mid-playback interrupts that music.
    try {
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session && session.type !== "playback") session.type = "ambient";
    } catch { /* unsupported */ }
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function soundEnabled() {
  try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; }
}
export function setSoundEnabled(on: boolean) {
  try { localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* ignore */ }
  if (on) audio();
}

function tone(c: AudioContext, { f0, f1 = f0, dur, gain = 0.18, type = "sine", delay = 0 }:
  { f0: number; f1?: number; dur: number; gain?: number; type?: OscillatorType; delay?: number }) {
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(c: AudioContext, { dur, gain = 0.08, from = 400, to = 2400, delay = 0 }: { dur: number; gain?: number; from?: number; to?: number; delay?: number }) {
  const t = c.currentTime + delay;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(from, t); bp.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t); src.stop(t + dur);
}

export type Sfx = "tick" | "drop" | "pop" | "whoosh" | "success" | "thud" | "glug";

/** Play a short UI sound (if sound is on). */
export function sfx(name: Sfx) {
  if (!soundEnabled()) return;
  const c = audio();
  if (!c) return;
  switch (name) {
    case "tick": tone(c, { f0: 1800, f1: 1200, dur: 0.035, gain: 0.06, type: "triangle" }); break;
    case "drop": tone(c, { f0: 1100, f1: 260, dur: 0.16, gain: 0.22 }); tone(c, { f0: 520, f1: 900, dur: 0.06, gain: 0.05, delay: 0.12 }); break;
    case "pop": tone(c, { f0: 420, f1: 900, dur: 0.09, gain: 0.16 }); break;
    case "whoosh": noise(c, { dur: 0.32, gain: 0.05 }); break;
    case "thud": tone(c, { f0: 140, f1: 55, dur: 0.22, gain: 0.3 }); break;
    case "glug": [0, 0.09, 0.18].forEach((d, i) => tone(c, { f0: 300 + i * 60, f1: 160 + i * 40, dur: 0.08, gain: 0.14, delay: d })); break;
    case "success":
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, { f0: f, dur: 0.5 - i * 0.05, gain: 0.11, type: "triangle", delay: i * 0.08 }));
      break;
  }
}

/** Haptic + matching sound in one call. */
export function feedback(name: Sfx, pattern?: number | number[]) {
  sfx(name);
  haptic(pattern ?? (name === "success" ? [30, 60, 30, 60, 80] : name === "thud" ? 35 : name === "tick" ? 6 : 14));
}
