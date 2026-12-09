// offline shell: cache-first for own files ; food catalogue = network only
const CACHE = "briciola-v3";
const SHELL = ["./", "index.html", "style.css", "manifest.webmanifest", "js/app.js", "js/db.js", "js/i18n.js", "js/nutrition.js", "js/data.js", "js/off.js", "js/sync.js",
  "icons/icon.svg", "favicon.ico", "icons/icon-32.png", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // api = always network (never cached: private, live)
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // own files: network first (updates show at once), cached copy when offline
  e.respondWith(caches.open(CACHE).then(async (c) => {
    try {
      const res = await fetch(e.request, { cache: "no-cache" });
      if (res.ok) c.put(e.request, res.clone());
      return res;
    } catch {
      return (await c.match(e.request, { ignoreSearch: true })) || Response.error();
    }
  }));
});
