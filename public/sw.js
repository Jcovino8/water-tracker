/* Fathom service worker.
   - Pages: network-first, falling back to the last cached copy so the app opens offline.
   - Build assets (/_next/static, icons): cache-first (they are content-hashed).
   - Everything else (Supabase API, other origins, /api, /nfc) is untouched.
   - Push handlers deliver coach reminders. */
const CACHE = "tally-v2";
const SHELL = ["/", "/manual-log", "/trends"];
// Build assets are content-hashed, so every deploy adds new ones under the same cache name. Keep only the newest
// STATIC_MAX of them (cache.keys() is insertion order) so storage doesn't grow forever on a home-screen PWA (0053a).
const STATIC_MAX = 300;
async function trimStatic() {
  const c = await caches.open(CACHE);
  const stat = (await c.keys()).filter((r) => { const p = new URL(r.url).pathname; return p.startsWith("/_next/static/") || p.startsWith("/icons/"); });
  await Promise.all(stat.slice(0, Math.max(0, stat.length - STATIC_MAX)).map((r) => c.delete(r)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => trimStatic()).catch(() => {}).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/nfc/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); } return res; })
        .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match("/"))),
    );
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).then(trimStatic).catch(() => {}); }
        return res;
      })),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || "Fathom";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "tally-coach",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) { c.navigate(url); return c.focus(); }
      return self.clients.openWindow(url);
    }),
  );
});
