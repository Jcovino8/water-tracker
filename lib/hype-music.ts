"use client";

// The intro's soundtrack: a 120 BPM track synthesized in the browser (no audio files to ship), rendered
// once with an OfflineAudioContext into a single buffer. The video's clock IS the audio clock, so every
// cut and slam lands exactly on the beat, and pausing audio pauses the video.
//
// Structure (beats at ~117 BPM, ~0.51 s each):
//   0–16    intro: heartbeat + dark pad            (the problem, on real footage)
//   16–53   build: four-on-the-floor, bass, claps  (headlines, effects, why tracking is hard)
//   53–57   breakdown: riser + snare roll, half-beat of silence
//   57      IMPACT: the tap (real footage)
//   57–119  drop: full beat, stabs, arps           (how it works, every feature, benefits)
//   119–123 fill into silence
//   123     IMPACT: logo (~63 s)
//   123–139 outro pad

export const BPM = (60 * 88) / 45; // ~117.3 BPM (tempo unchanged from the original cut)
export const BEAT = 60 / BPM;
// Section boundaries (beats). The opening is long enough to read; the drop is tighter.
export const INTRO_END = 16;  // heartbeat intro: the problem
export const BREAK_AT = 53;   // breakdown starts (riser + snare roll)
export const DROP = 57;       // IMPACT: the tap
export const DROP_END = 119;
export const LOGO_BEAT = 123; // ~63 s, ~65 s with the outro
export const TOTAL_BEATS = LOGO_BEAT + 16;
const SR = 44100;
const LENGTH_S = TOTAL_BEATS * BEAT + 3;

/** Beats where a new shot starts (used for whooshes). Mirrors the shot list in components/onboarding/hype.tsx. */
export const CUTS = [8, 16, 24, 37, 45, 53, 62, 70, 78, 84, 92, 98, 107, 113];
const IMPACTS = [DROP, LOGO_BEAT];

const CHORDS: { bass: number; tones: number[] }[] = [
  { bass: 55, tones: [220, 261.63, 329.63] }, // Am
  { bass: 43.65, tones: [174.61, 220, 261.63] }, // F
  { bass: 65.41, tones: [196, 261.63, 329.63] }, // C
  { bass: 49, tones: [196, 246.94, 293.66] }, // G
];
const chordAt = (beat: number) => CHORDS[Math.floor(beat / 4) % 4];

/** Haptic hits, by beat. ms number or vibrate pattern. */
export const HAPTICS: { beat: number; pattern: number | number[] }[] = (() => {
  const out: { beat: number; pattern: number | number[] }[] = [];
  for (let b = 0; b < INTRO_END; b += 2) out.push({ beat: b, pattern: [14, 110, 8] }); // heartbeat
  for (let b = INTRO_END; b < BREAK_AT; b++) out.push({ beat: b, pattern: b >= 24 && b < 32 ? 28 : 10 });
  for (let b = 46; b < 50; b++) out.push({ beat: b + 0.5, pattern: [30, 30, 30] }); // tedious logging buzz
  out.push({ beat: DROP, pattern: [90, 40, 60] }); // the tap
  for (let b = DROP + 1; b < DROP_END; b++) out.push({ beat: b, pattern: b % 4 === 0 ? 22 : 10 });
  out.push({ beat: 74, pattern: [30, 50, 30, 50, 60] }); // ring closes
  out.push({ beat: 110, pattern: [20, 40, 20] }); // you hit #1
  for (let b = DROP_END; b < LOGO_BEAT; b += 0.5) out.push({ beat: b, pattern: 8 });
  out.push({ beat: LOGO_BEAT, pattern: [90, 50, 90, 50, 140] });
  return out.sort((a, b) => a.beat - b.beat);
})();

type Ctx = BaseAudioContext;
let noiseBuf: AudioBuffer | null = null;
function noiseSource(c: Ctx, t: number, dur: number) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  s.start(t);
  s.stop(t + dur + 0.05);
  return s;
}
function env(c: Ctx, t: number, peak: number, attack: number, decay: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function kick(c: Ctx, out: AudioNode, t: number, gain = 1) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(165, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.28);
  const g = env(c, t, gain, 0.003, 0.42);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + 0.5);
  const click = c.createOscillator();
  click.type = "triangle";
  click.frequency.value = 2200;
  const cg = env(c, t, 0.25 * gain, 0.001, 0.012);
  click.connect(cg).connect(out);
  click.start(t); click.stop(t + 0.03);
}
function clap(c: Ctx, out: AudioNode, t: number, gain = 0.5) {
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1700; bp.Q.value = 0.9;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  [0, 0.011, 0.022].forEach((d) => { g.gain.setValueAtTime(gain, t + d); g.gain.exponentialRampToValueAtTime(gain * 0.3, t + d + 0.009); });
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  noiseSource(c, t, 0.22).connect(bp).connect(g).connect(out);
}
function hat(c: Ctx, out: AudioNode, t: number, gain = 0.16, dur = 0.035) {
  const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7500;
  noiseSource(c, t, dur).connect(hp).connect(env(c, t, gain, 0.001, dur)).connect(out);
}
function snare(c: Ctx, out: AudioNode, t: number, gain = 0.3) {
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.7;
  noiseSource(c, t, 0.12).connect(bp).connect(env(c, t, gain, 0.002, 0.11)).connect(out);
  const o = c.createOscillator(); o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
  o.connect(env(c, t, gain * 0.6, 0.002, 0.08)).connect(out); o.start(t); o.stop(t + 0.12);
}
function bass(c: Ctx, out: AudioNode, t: number, f: number, dur: number, gain = 0.32, cutoff = 420) {
  const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
  const sub = c.createOscillator(); sub.frequency.value = f;
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 5;
  lp.frequency.setValueAtTime(cutoff * 2.2, t); lp.frequency.exponentialRampToValueAtTime(cutoff, t + dur);
  const g = env(c, t, gain, 0.005, dur);
  o.connect(lp).connect(g); sub.connect(g); g.connect(out);
  o.start(t); sub.start(t); o.stop(t + dur + 0.05); sub.stop(t + dur + 0.05);
}
function saws(c: Ctx, out: AudioNode, t: number, freqs: number[], dur: number, gain: number, cutoff: number, attack = 0.005) {
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = cutoff; lp.Q.value = 1;
  const g = env(c, t, gain, attack, dur);
  lp.connect(g).connect(out);
  for (const f of freqs) for (const det of [-9, 9]) {
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + attack + dur + 0.05);
  }
}
function pad(c: Ctx, out: AudioNode, t: number, freqs: number[], dur: number, gain: number, cutoff: number) {
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = cutoff;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.35);
  g.gain.setValueAtTime(gain, t + dur - 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
  lp.connect(g).connect(out);
  for (const f of freqs) for (const det of [-12, 0, 12]) {
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f / 2; o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + dur + 0.2);
  }
}
function whoosh(c: Ctx, out: AudioNode, end: number, dur = 0.45, gain = 0.22) {
  const t = end - dur;
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(5000, end);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, end - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.06);
  noiseSource(c, t, dur + 0.1).connect(bp).connect(g).connect(out);
}
function riser(c: Ctx, out: AudioNode, t: number, dur: number) {
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2;
  bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + dur); g.gain.setValueAtTime(0.0001, t + dur + 0.01);
  noiseSource(c, t, dur).connect(bp).connect(g).connect(out);
  const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200;
  const og = c.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.06, t + dur); og.gain.setValueAtTime(0.0001, t + dur + 0.01);
  o.connect(lp).connect(og).connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function impact(c: Ctx, out: AudioNode, t: number) {
  const o = c.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.4);
  o.connect(env(c, t, 1, 0.004, 1.5)).connect(out); o.start(t); o.stop(t + 1.6);
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(9000, t); lp.frequency.exponentialRampToValueAtTime(1200, t + 2.4);
  noiseSource(c, t, 2.6).connect(lp).connect(env(c, t, 0.32, 0.003, 2.5)).connect(out);
  kick(c, out, t, 1.1);
}
function ping(c: Ctx, out: AudioNode, t: number) {
  [1568, 2093].forEach((f, i) => {
    const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = f;
    o.connect(env(c, t + i * 0.07, 0.09, 0.003, 0.18)).connect(out); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.25);
  });
}

let cached: Promise<AudioBuffer | null> | null = null;

/** Render the full track once (no user gesture needed for offline rendering). */
export function renderTrack(): Promise<AudioBuffer | null> {
  if (cached) return cached;
  cached = (async () => {
    if (typeof window === "undefined") return null;
    const OAC = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!OAC) return null;
    const c = new OAC(2, Math.ceil(SR * LENGTH_S), SR);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    const master = c.createGain(); master.gain.value = 0.85;
    master.connect(comp).connect(c.destination);
    // Sidechain-style duck for pads and bass so the kick punches through.
    const duck = c.createGain(); duck.connect(master);
    const T = (b: number) => b * BEAT;
    const duckAt = (b: number) => { const t = T(b); duck.gain.setValueAtTime(0.3, t); duck.gain.linearRampToValueAtTime(1, t + 0.22); };

    // Intro: heartbeat + dark pad.
    for (let b = 0; b < INTRO_END; b += 2) { kick(c, master, T(b), 0.55); kick(c, master, T(b) + 0.2, 0.35); }
    for (let b = 0; b < INTRO_END; b += 4) pad(c, duck, T(b), chordAt(b).tones, T(4), 0.05 + Math.min(b, 8) * 0.0006, 500 + b * 40);

    // Build.
    for (let b = INTRO_END; b < BREAK_AT; b++) {
      kick(c, master, T(b), 0.9); duckAt(b);
      hat(c, master, T(b + 0.5));
      if (b >= INTRO_END + 4 && b % 2 === 1) clap(c, master, T(b), 0.45);
      const ch = chordAt(b);
      bass(c, duck, T(b + 0.5), ch.bass, 0.2, 0.3, 380);
      if (b % 4 === 0) pad(c, duck, T(b), ch.tones, T(4), 0.045, 1200);
    }
    for (let b = 46; b < 50; b++) ping(c, master, T(b + 0.5));

    // Breakdown: riser + accelerating snare roll, then a half beat of silence.
    const K = BREAK_AT;
    riser(c, master, T(K), T(3.5));
    pad(c, duck, T(K), CHORDS[3].tones, T(3.5), 0.05, 1800);
    for (let b = K; b < K + 2; b += 0.5) snare(c, master, T(b), 0.16);
    for (let b = K + 2; b < K + 3; b += 0.25) snare(c, master, T(b), 0.22);
    for (let b = K + 3; b < K + 3.5; b += 0.125) snare(c, master, T(b), 0.28);

    // Drop.
    for (let b = DROP; b < DROP_END; b++) {
      kick(c, master, T(b), 1); duckAt(b);
      if (b % 2 === 1) clap(c, master, T(b), 0.55);
      for (let s = 0; s < 4; s++) hat(c, master, T(b + s / 4), s === 2 ? 0.2 : 0.09, s === 2 ? 0.09 : 0.03);
      const ch = chordAt(b);
      bass(c, duck, T(b + 0.5), ch.bass, 0.21, 0.36, 650);
      bass(c, duck, T(b + 0.75), ch.bass * 2, 0.1, 0.16, 900);
      if (b % 2 === 0) saws(c, duck, T(b + 0.5), ch.tones.map((f) => f * 2), 0.16, 0.035, 3200);
      if (b >= DROP + 8) { // arp
        const arp = [...ch.tones, ch.tones[1] * 2];
        for (let s = 0; s < 2; s++) {
          const o = c.createOscillator(); o.type = "square"; o.frequency.value = arp[(b * 2 + s) % 4] * 2;
          const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
          o.connect(lp).connect(env(c, T(b + s / 2), 0.025, 0.003, 0.18)).connect(duck);
          o.start(T(b + s / 2)); o.stop(T(b + s / 2) + 0.22);
        }
      }
      if (b % 4 === 0) pad(c, duck, T(b), ch.tones, T(4), 0.03, 2400);
    }
    // Fill into the logo.
    riser(c, master, T(DROP_END), T(3.5));
    for (let b = DROP_END; b < LOGO_BEAT - 0.5; b += 0.25) snare(c, master, T(b), 0.12 + (b - DROP_END) * 0.05);
    for (let b = DROP_END; b < LOGO_BEAT - 1; b++) kick(c, master, T(b), 0.8);

    // Impacts and transitions.
    IMPACTS.forEach((b) => impact(c, master, T(b)));
    CUTS.forEach((b) => whoosh(c, master, T(b), 0.42, b < BREAK_AT ? 0.14 : 0.2));

    // Outro: big held chord, then a soft pad with a slow pulse.
    const L = LOGO_BEAT;
    saws(c, master, T(L), [220, 261.63, 329.63, 440], 3.5, 0.06, 4000, 0.01);
    pad(c, master, T(L), [220, 261.63, 329.63], T(8), 0.06, 1600);
    pad(c, master, T(L + 8), [174.61, 220, 261.63], T(8), 0.05, 1200);
    for (let b = L + 2; b < TOTAL_BEATS; b += 2) kick(c, master, T(b), 0.5 - (b - L - 2) * 0.03);

    return c.startRendering();
  })().catch(() => null);
  return cached;
}
