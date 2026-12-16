/*
 * 10IS service worker. Kept deliberately small:
 * - pages: network first, falling back to the last good copy of the app, then an offline page;
 * - built assets (hashed, immutable): cache first;
 * - the API and anything cross-origin: never cached, always live.
 */
const VERSION = "10is-v3";
const SHELL = `${VERSION}-shell`;
// Visited pages live apart from the four files below, so the offline page is never mistaken for one or tidied away.
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/favicon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Keep the latest app shell so the app still opens with no signal (e.g. at a club with no reception).
          // Each page has its own title and content now, so keep each under its own path (the last few).
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(PAGES).then(async (c) => {
              await c.put(url.pathname, copy);
              const keys = await c.keys();
              for (const k of keys.slice(0, Math.max(0, keys.length - 25))) await c.delete(k);
            });
          }
          return res;
        })
        .catch(async () => {
          const c = await caches.open(PAGES);
          // This page if we have it, else any page we have (the app routes itself), else the offline page.
          return (await c.match(url.pathname)) || (await c.match("/")) || (await c.keys().then((k) => (k.length ? c.match(k[k.length - 1]) : undefined))) || caches.match("/offline.html");
        }),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(ASSETS).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
  }
});
