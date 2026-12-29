"use client";

import { isNative, nativeShare } from "@/lib/native";
import { useState } from "react";
import { fetchOverview, fetchProfile, fmtOz } from "@/lib/tally";
import { toast } from "@/components/ui";

async function drawCard(): Promise<Blob> {
  const [o, p] = await Promise.all([fetchOverview(7), fetchProfile()]);
  const week = o.daily.slice(-7);
  const weekOz = week.reduce((s, d) => s + d.oz, 0);
  const hits = week.filter((d) => d.oz >= d.goal).length;
  await document.fonts?.ready;

  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0B1418"); bg.addColorStop(1, "#000");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 420, 40, W / 2, 420, 520);
  glow.addColorStop(0, "rgba(47,211,240,0.28)"); glow.addColorStop(1, "rgba(47,211,240,0)");
  g.fillStyle = glow; g.fillRect(0, 0, W, H);

  const cond = "'Barlow Condensed', 'Arial Narrow', sans-serif";
  const sans = "Inter, -apple-system, sans-serif";
  g.textAlign = "center";
  g.fillStyle = "#2FD3F0"; g.font = `700 44px ${cond}`;
  g.fillText("FATHOM", W / 2, 130);
  g.fillStyle = "#fff"; g.font = `800 320px ${cond}`;
  g.fillText(String(o.current_streak), W / 2, 560);
  g.fillStyle = "rgba(255,255,255,0.6)"; g.font = `600 48px ${sans}`;
  g.fillText(o.current_streak === 1 ? "DAY STREAK" : "DAY STREAK", W / 2, 640);

  // week bars
  const bw = 90, gap = 34, x0 = (W - (7 * bw + 6 * gap)) / 2, base = 1010, maxH = 230;
  week.forEach((d, i) => {
    const h = Math.max(12, Math.min(1, d.oz / Math.max(d.goal, 1)) * maxH);
    g.fillStyle = d.oz >= d.goal ? "#22E07A" : "rgba(47,211,240,0.55)";
    g.beginPath(); g.roundRect(x0 + i * (bw + gap), base - h, bw, h, 18); g.fill();
    g.fillStyle = "rgba(255,255,255,0.45)"; g.font = `600 30px ${sans}`;
    g.fillText(new Date(d.date + "T12:00").toLocaleDateString([], { weekday: "narrow" }), x0 + i * (bw + gap) + bw / 2, base + 50);
  });

  g.fillStyle = "#fff"; g.font = `700 64px ${cond}`;
  g.fillText(`${fmtOz(weekOz)} OZ  ·  ${hits}/7 GOALS`, W / 2, 1170);
  g.fillStyle = "rgba(255,255,255,0.45)"; g.font = `500 34px ${sans}`;
  g.fillText(`${p.display_name} · this week`, W / 2, 1240);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("render failed"))), "image/png"));
}

export function ShareButton() {
  const [busy, setBusy] = useState(false);
  async function share() {
    setBusy(true);
    try {
      const blob = await drawCard();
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
    } finally { setBusy(false); }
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
