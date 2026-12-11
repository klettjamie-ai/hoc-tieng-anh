// Học tiếng Anh service worker (v1).
// Lesson JSON + MP3 files have content-hashed names (data/<16 hex>.json|.mp3) → cache-first (works offline).
// Shell, navigations and data/index.json → network-first with {cache:'no-store'} so a stale index.html can never
// stick around; falls back to this worker's cache when offline. Only caches named "hoctienganh-*" are touched
// (the "Bài học" app lives on the same origin with its own "baihoc-*" caches).
const C = "hoctienganh-v2";
const SHELL = ["./", "index.html", "app.js?v=2", "style.css?v=2", "manifest.webmanifest?v=2", "icon-180.png?v=2", "icon-192.png?v=2", "icon-512.png?v=2", "icon-512-maskable.png?v=2", "favicon-32.png?v=2", "data/index.json"];
const net = r => fetch(r, { cache: "no-store" });

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "no-store" })))).catch(() => {}));
});

self.addEventListener("activate", e => {
  // A newer worker replacing an older one: drop old caches and reload open windows so they get the new shell.
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(x => x.startsWith("hoctienganh-") && x !== C);
    await Promise.all(old.map(x => caches.delete(x)));
    await self.clients.claim();
    if (!old.length) return;
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    await Promise.all(list.map(c => c.navigate(c.url).catch(() => {})));
  })());
});

self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url); if (u.origin !== location.origin) return;
  const scope = new URL(self.registration.scope).pathname; if (!u.pathname.startsWith(scope)) return;
  const immutable = /\/data\/[0-9a-f]{16}\.(json|mp3)$/.test(u.pathname);
  const key = r.mode === "navigate" ? "./" : r;
  if (immutable) {
    e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || fetch(r).then(n => { if (n.ok && n.status === 200) { const cp = n.clone(); caches.open(C).then(c => c.put(r, cp)); } return n; })));
    return;
  }
  e.respondWith(net(r).then(n => { if (n && n.ok && n.type === "basic" && !n.redirected) { const cp = n.clone(); caches.open(C).then(c => c.put(key, cp)).catch(() => {}); } return n; })
    .catch(() => caches.match(key).then(m => m || caches.match(r, { ignoreSearch: true })).then(m => m || new Response("Ngoại tuyến", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }))));
});
