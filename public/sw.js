/* Ohio Soil Mapper service worker: keeps the app itself available offline-ish and up to date.
   Map tiles, parcels and elevation come live from the network; aerial tiles a job saved for offline are the fallback with no signal. */
const CACHE = "osm-shell-v219";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./style-bg.jpg", "./odh-p1.png", "./odh-p2.png", "./fonts/report/arial.ttf", "./fonts/report/bitter.ttf", "./fonts/report/calibri.ttf", "./fonts/report/cambria.ttf", "./fonts/report/comic.ttf", "./fonts/report/courier.ttf", "./fonts/report/crimson.ttf", "./fonts/report/firasans.ttf", "./fonts/report/georgia.ttf", "./fonts/report/lora.ttf", "./fonts/report/montserrat.ttf", "./fonts/report/opensans.ttf", "./fonts/report/poppins.ttf", "./fonts/report/roboto.ttf", "./fonts/report/times.ttf", "./fonts/report/verdana.ttf", "./lib/pdf.min.mjs", "./lib/pdf.worker.min.mjs"];   // PDF.js: signed reports show with no signal too
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && !k.startsWith("osm-offline")).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(e.request.method === "GET" && u.origin !== location.origin && /\/tile\//.test(u.pathname) && /(^|\.)maps\.ohio\.gov$|basemap\.nationalmap\.gov$/.test(u.hostname)){
    // aerial tiles: live, but with no signal fall back to the ones a job saved for offline
    e.respondWith(fetch(e.request).catch(() => caches.open("osm-offline-tiles").then(c => c.match(e.request.url)).then(r => r || Response.error()))); return; }
  if(e.request.method !== "GET" || u.origin !== location.origin) return;          // map services: straight to network
  if(u.pathname.startsWith("/api/")) return;                                        // account + job backup: never cached
  e.respondWith(fetch(e.request, {cache: "no-cache"}).then(r => {   // always ask the server whether the page changed (user: the tablet kept an old copy)
 const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match("./index.html"))));   // network first, cache if offline
});
