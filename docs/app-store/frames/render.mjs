// 0040: renders captioned App Store frames from the raw 1290x2796 captures.
// Usage: node docs/app-store/frames/render.mjs   (needs Google Chrome; CDP port 9505, override with PORT)
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, "../screenshots/framed");
const PORT = process.env.PORT || "9505";
const FRAMES = [
  ["00-tap.png", "01-tap.png", "Tap your bottle. Done.", "One tap with your phone logs a full bottle."],
  ["01-today.png", "02-today.png", "Know where you stand", "Your ring shows where you should be by now."],
  ["04-coach.png", "03-coach.png", "A coach that knows your day", "Ask anything, or tell it what you drank."],
  ["03-social.png", "04-crew.png", "Hydrate with your crew", "Friends, groups and weekly races."],
  ["02-trends.png", "05-trends.png", "See your rhythm", "Streaks, best days and your dry spells."],
];

fs.mkdirSync(out, { recursive: true });
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", `--remote-debugging-port=${PORT}`, "--allow-file-access-from-files",
  `--user-data-dir=/tmp/fathom-frames-${PORT}`, "about:blank",
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);
const target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); pending[d.id]?.(d.result); delete pending[d.id]; };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;

await send("Emulation.setDeviceMetricsOverride", { width: 1290, height: 2796, deviceScaleFactor: 1, mobile: false });
for (const [shot, name, h, s] of FRAMES) {
  const url = pathToFileURL(path.join(dir, "frame.html")).href + "?" + new URLSearchParams({ shot, h, s });
  await send("Page.navigate", { url });
  await sleep(1500);
  const check = await ev(`(async () => { await document.fonts.ready; const img = document.getElementById("img"); await img.decode().catch(() => {});
    const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
    return { fonts: document.fonts.check('700 112px "Barlow Condensed"') && document.fonts.check('500 44px Inter'), img: img.naturalWidth,
      h: lines(document.getElementById("h")), s: lines(document.getElementById("s")) }; })()`);
  if (!check?.fonts || !check.img || check.h > 2 || check.s > 2) { console.error(name, "failed", check); chrome.kill(); process.exit(1); }
  const shotData = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(out, name), Buffer.from(shotData.data, "base64"));
  console.log(name, check);
}
chrome.kill();
process.exit(0);
