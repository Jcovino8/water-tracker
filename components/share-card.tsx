"use client";

import { isNative, nativeShare } from "@/lib/native";
import { useState } from "react";
import { fetchOverview, fetchProfile, fmtOz, type DayTotal } from "@/lib/tally";
import { toast } from "@/components/ui";

export type CardWeek = { days: DayTotal[]; label: string; streak: number; name: string };

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>((res) => {
    const i = new Image();
    i.onload = () => res(i); i.onerror = () => res(null); i.src = src;
  });
}

const cssVar = (n: string, fb: string) => (typeof document !== "undefined" && getComputedStyle(document.body).getPropertyValue(n).trim()) || fb;

/** 1080x1350 share image in the app's light lake + glass look (0058). */
export async function drawCard(week: CardWeek): Promise<Blob> {
  const days = week.days.slice(-7);
  const weekOz = days.reduce((s, d) => s + d.oz, 0);
  const hits = days.filter((d) => d.goal > 0 && d.oz >= d.goal).length;
  await document.fonts?.ready;
  const bgImg = await loadImage("/bg-lake-v2.jpg");

  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const ink = cssVar("--text", "#1c1f33"), ink3 = cssVar("--text-3", "#6e7289");
  const hydro = cssVar("--hydro", "#3a7fb3"), good = cssVar("--good", "#3a9670");
  const num = `${cssVar("--font-barlow", "'Barlow Condensed'")}, 'Arial Narrow', sans-serif`;
  const sans = `${cssVar("--font-inter", "Inter")}, -apple-system, sans-serif`;

  // Lake background (cover, top-anchored) with a soft gradient fallback.
  if (bgImg) {
    const sc = Math.max(W / bgImg.width, H / bgImg.height);
    g.drawImage(bgImg, (W - bgImg.width * sc) / 2, 0, bgImg.width * sc, bgImg.height * sc);
  } else {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#a9bcdb"); bg.addColorStop(0.55, "#f1e4ec"); bg.addColorStop(1, "#dfe3d6");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
  }

  // Glass panel.
  const px = 80, py = 150, pw = W - 160, ph = 1090;
  g.save();
  g.shadowColor = "rgba(58,127,179,0.18)"; g.shadowBlur = 60; g.shadowOffsetY = 16;
  g.fillStyle = "rgba(255,255,255,0.74)";
  g.beginPath(); g.roundRect(px, py, pw, ph, 56); g.fill();
  g.restore();
  g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 2;
  g.beginPath(); g.roundRect(px, py, pw, ph, 56); g.stroke();

  g.textAlign = "center";
  g.fillStyle = ink; g.font = `700 40px ${num}`;
  g.letterSpacing = "10px";
  g.fillText("FATHOM", W / 2 + 5, 100);
  g.letterSpacing = "4px";
  g.fillStyle = ink3; g.font = `600 30px ${num}`;
  g.fillText(week.label.toUpperCase(), W / 2 + 2, py + 90);
  g.letterSpacing = "0px";

  g.fillStyle = ink; g.font = `700 300px ${num}`;
  g.fillText(`${hits}/7`, W / 2, py + 400);
  g.fillStyle = ink3; g.font = `500 42px ${sans}`;
  g.fillText("days on goal", W / 2, py + 470);

  // Bars: each day vs its own goal (capped at the goal).
  const bw = 80, gap = 30, x0 = (W - (7 * bw + 6 * gap)) / 2, base = py + 800, maxH = 240;
  days.forEach((d, i) => {
    const x = x0 + i * (bw + gap);
    g.fillStyle = "rgba(35,38,58,0.07)";
    g.beginPath(); g.roundRect(x, base - maxH, bw, maxH, 22); g.fill();
    const hit = d.goal > 0 && d.oz >= d.goal;
    const h = d.oz > 0 ? Math.max(20, Math.min(1, d.oz / Math.max(d.goal, 1)) * maxH) : 0;
    if (h) { g.fillStyle = hit ? good : hydro; g.beginPath(); g.roundRect(x, base - h, bw, h, 22); g.fill(); }
    g.fillStyle = ink3; g.font = `600 30px ${num}`;
    g.fillText(new Date(d.date + "T12:00").toLocaleDateString([], { weekday: "narrow" }), x + bw / 2, base + 50);
  });

  g.fillStyle = ink; g.font = `700 60px ${num}`;
  g.fillText(`${fmtOz(weekOz)} oz  ·  ${week.streak} day streak`, W / 2, py + 945);
  g.fillStyle = ink3; g.font = `500 34px ${sans}`;
  g.fillText(week.name, W / 2, py + 1020);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("render failed"))), "image/png"));
}

/** Share (or save) a week card. Returns false only on a real failure. */
export async function shareWeek(week: CardWeek) {
  try {
    const blob = await drawCard(week);
    const file = new File([blob], "fathom-week.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: "My hydration week on Fathom" });
    } else if (isNative()) {
      // WKWebView can't download files; fall back to sharing the text.
      await nativeShare({ title: "Fathom", text: "My hydration week on Fathom" });
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast("Image saved");
    }
  } catch (e) {
    if ((e as Error).name !== "AbortError") toast("Couldn't create the share card");
  }
}

export function ShareButton() {
  const [busy, setBusy] = useState(false);
  async function share() {
    setBusy(true);
    try {
      const [o, p] = await Promise.all([fetchOverview(7), fetchProfile()]);
      await shareWeek({ days: o.daily.slice(-7), label: "Last 7 days", streak: o.current_streak, name: p.display_name });
    } catch { toast("Couldn't create the share card"); } finally { setBusy(false); }
  }
  return (
    <button type="button" aria-label="Share my week" onClick={share} disabled={busy}
      className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 disabled:opacity-50">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 15V3M7 8l5-5 5 5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      </svg>
    </button>
  );
}
