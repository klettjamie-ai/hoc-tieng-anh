// Học tiếng Anh service worker (v4).
// Lesson JSON + MP3 files have content-hashed names (data/<16 hex>.json|.mp3) → cache-first (works offline).
// Shell, navigations and data/index.json → network-first with {cache:'no-store'} so a stale index.html can never
// stick around; falls back to this worker's cache when offline. Only caches named "hoctienganh-*" are touched
// (the "Bài học" app lives on the same origin with its own "baihoc-*" caches).
const C = "hoctienganh-v4";
const SHELL = ["./", "index.html", "boot.js?v=4", "version.json", "app.js?v=4.1", "style.css?v=4", "manifest.webmanifest?v=4", "icon-180.png?v=4", "icon-192.png?v=4", "icon-512.png?v=4", "icon-512-maskable.png?v=4", "favicon-32.png?v=4", "data/index.json"];
const net = r => fetch(r, { cache: "no-store" });

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "no-store" })))).catch(() => {}));
});

self.addEventListener("activate", e => {
  // A newer worker replacing an older one: drop the old caches and take over the open windows.
  // NOTE: never wait on client.navigate() in here. In WebKit the navigation waits for this worker to finish activating
  // while activation waits for the navigation → the worker stays "activating" and every fetch of the page fails
  // until the app is relaunched. The page reloads itself on "controllerchange" (and boot.js checks version.json).
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(x => x.startsWith("hoctienganh-") && x !== C).map(x => caches.delete(x)));
    await self.clients.claim();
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
  e.respondWith((r.mode === "navigate" ? Promise.race([net(r), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 8000))]) : net(r)).then(n => { if (n && n.ok && n.type === "basic" && !n.redirected) { const cp = n.clone(); caches.open(C).then(c => c.put(key, cp)).catch(() => {}); } return n; })
    .catch(() => caches.match(key).then(m => m || caches.match(r, { ignoreSearch: true })).then(m => m || new Response("Ngoại tuyến", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }))));
});
