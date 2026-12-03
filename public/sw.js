/* Ohio Soil Mapper service worker: keeps the app itself available offline-ish and up to date.
   Map tiles, parcels and elevation always come live from the network (never cached here). */
const CACHE = "osm-shell-v105";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./style-bg.jpg", "./odh-p1.png", "./odh-p2.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(e.request.method !== "GET" || u.origin !== location.origin) return;          // map services: straight to network
  if(u.pathname.startsWith("/api/")) return;                                        // account + job backup: never cached
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match("./index.html"))));   // network first, cache if offline
});
