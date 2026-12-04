/* ============================ save a job for offline (user, 2026-12-03 — "some job sites have no service") ============================
   Loads the site area once while there's signal: the aerial photo tiles (zoom 14–19, ~250 of them, kept in Cache Storage "osm-offline-tiles",
   which the service worker falls back to when the network fails) and the parcel, road, soil, township and contour data (already
   kept on the device by cached()/IDB; with no signal an older copy is used rather than nothing — core.js). The job itself and its
   test holes are always on the phone. meta.offlineAt marks it (Job info prep checklist). */
const OFF_CACHE = "osm-offline-tiles";
let offStop = false;
function offArea(){ const p = jobPlace(); let c;
  if(p && p.lat != null) c = toMerc(p.lon, p.lat); else c = [view.cx, view.cy];
  const half = 300/Math.cos(toLL(c[0], c[1])[1]*Math.PI/180);   // ~300 m each way on the ground (a wider area at the lower zooms)
  return {box: [c[0] - half, c[1] - half, c[0] + half, c[1] + half], guess: !(p && p.lat != null)}; }
function tilesIn(box, z){ const ts = 2*O/2**z, out = [];
  const x0 = Math.floor((box[0] + O)/ts), x1 = Math.floor((box[2] + O)/ts), y0 = Math.floor((O - box[3])/ts), y1 = Math.floor((O - box[1])/ts);
  for(let y = y0; y <= y1; y++) for(let x = x0; x <= x1; x++) out.push([z, y, x]); return out; }
function offMsg(t, pct){ $("offMsg").textContent = t; if(pct != null) $("offBar").style.width = Math.round(pct*100) + "%"; }
async function saveOffline(){
  if(!navigator.onLine){ note("Saving for offline needs signal — do it at the office before you go", 4000); return; }
  if(!("caches" in window)){ note("This browser can't keep map pictures offline", 4000); return; }
  const {box, guess} = offArea(); offStop = false;
  $("jobDlg").hidden = true; $("offDlg").hidden = false; $("offX").textContent = "Stop"; $("offX").classList.add("alt"); offMsg(guess ? "No test hole or parcel yet — saving the area on screen…" : "Saving the map around the site…", 0);
  const src = BASEMAPS[basemap()] && basemap() !== "none" ? BASEMAPS[basemap()] : BASEMAPS.current;
  const list = []; for(let z = 14; z <= Math.min(19, src.max); z++) list.push(...tilesIn(z < 17 ? [box[0] - (box[2] - box[0]), box[1] - (box[3] - box[1]), box[2] + (box[2] - box[0]), box[3] + (box[3] - box[1])] : box, z));
  const cache = await caches.open(OFF_CACHE); let done = 0, fail = 0;
  const work = list.slice(), worker = async () => { while(work.length && !offStop){ const [z, y, x] = work.shift(), url = src.url(z, y, x);
      try { if(!(await cache.match(url))){ const r = await fetch(url); if(!r.ok) throw new Error(r.status); await cache.put(url, r); } } catch(e){ fail++; }   // a normal (CORS) fetch: an opaque one costs ~7 MB of storage each
      done++; if(done % 5 === 0 || done === list.length) offMsg(`Aerial photos: ${done} of ${list.length}`, 0.75*done/list.length); } };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
  if(offStop){ offMsg("Stopped — nothing is lost; save again any time.", 0); $("offX").textContent = "Close"; return; }
  // the line layers: look at the site at the zooms the map uses; each piece is kept on the device as it loads
  const was = {...view};
  for(const z of [16, 17.5, 18.5]){ if(offStop) break; view = {cx: (box[0] + box[2])/2, cy: (box[1] + box[3])/2, z}; changed(); offMsg(`Parcels, roads, soils and contours (${z < 17 ? "1" : z < 18 ? "2" : "3"} of 3)…`, 0.75 + 0.08*(z - 15.5));
    const t0 = Date.now(); await new Promise(r => setTimeout(r, 700)); while(Date.now() - t0 < 25000 && (pending > 0 || demActive > 0 || demQueue.length)) await new Promise(r => setTimeout(r, 300)); }
  view = was; changed();
  meta.offlineAt = Date.now(); touched(); jobLastSaved = ""; await jobsSaveCurrent();
  offMsg(`Saved for offline${fail ? ` (${fail} map pictures couldn't be saved)` : ""}. On site without signal the map, parcels and contours still show. On iPhone, use the app from the Home Screen so it isn't cleared.`, 1);
  $("offX").textContent = "Done"; $("offX").classList.remove("alt"); }
$("offX").addEventListener("click", () => { if($("offX").textContent === "Stop"){ offStop = true; return; } $("offDlg").hidden = true; openJob(false); });

/* ============================ automatic offline aerials (user, 2026-12-04) ============================
   Every job with a subject parcel keeps the aerial photo of that parcel plus 600 ft around it on the device, saved quietly in the
   background whenever the job is open with signal (zoom 15–19, the same Cache Storage the service worker falls back to). Only the
   aerial — no other layers. The 50 most recently opened jobs keep theirs; older ones, and a job a week after its report is signed, are cleared
   (a picture another kept job still uses stays). Index in localStorage KEY-offauto: {jobId: {at, s: basemap key, k: area key, t: ["z/y/x", …]}}. */
const OFF_AUTO_KEY = KEY + "-offauto", OFF_AUTO_KEEP = 50, OFF_BUF_M = 600*0.3048, OFF_DONE_KEEP = 7*864e5;   // signed jobs keep theirs a week (user, 2026-12-04)
const offIdx = () => { try { return JSON.parse(localStorage.getItem(OFF_AUTO_KEY) || "{}") || {}; } catch(e){ return {}; } };
const offIdxSave = o => { try { localStorage.setItem(OFF_AUTO_KEY, JSON.stringify(o)); } catch(e){} };
const offSrc = () => { const b = basemap(); return b === "osip3" ? "osip3" : "current"; };   // always an aerial, even if the street map is showing
function offParcelBox(){ if(!selected.size) return null; let bb = null;
  for(const f of selected.values()){ const b = f.bb || bbox(f.rings); bb = bb ? [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])] : b.slice(); }
  const lat = toLL((bb[0] + bb[2])/2, (bb[1] + bb[3])/2)[1], pad = OFF_BUF_M/Math.cos(lat*Math.PI/180);   // 600 ft on the ground
  return [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad]; }
function offTiles(box, src){ const out = [];
  for(let z = Math.min(19, BASEMAPS[src].max); z >= 15; z--){ const t = tilesIn(box, z); if(z === 19 && t.length > 900) continue; out.push(...t.map(([z, y, x]) => `${z}/${y}/${x}`)); }   // a huge farm: skip the closest zoom
  return out; }
const offURL = (src, t) => { const [z, y, x] = t.split("/").map(Number); return BASEMAPS[src].url(z, y, x); };
let offAutoBusy = false, offAutoT = 0, offAutoFail = 0;   // after a failed try (weak signal), wait 3 minutes before the next
function autoOfflineSoon(ms = 4000){ clearTimeout(offAutoT); offAutoT = setTimeout(autoOffline, ms); }
async function autoOffline(){
  if(offAutoBusy || !navigator.onLine || !("caches" in window) || !meta.jobId || Date.now() - offAutoFail < 180e3) return;
  const signedAt = meta.report && meta.report.state === "signed" ? meta.report.at || Date.now() : 0;
  if(signedAt && Date.now() - signedAt > OFF_DONE_KEEP){ offDrop(meta.jobId); return; }   // finalized over a week ago: not needed offline any more
  const box = offParcelBox(); if(!box) return;
  const src = offSrc(), k = src + ":" + box.map(v => Math.round(v/20)).join(","), id = meta.jobId, idx = offIdx(), cur = idx[id];
  const cache = await caches.open(OFF_CACHE);
  if(cur && cur.k === k && cur.t.length && await cache.match(offURL(src, cur.t[cur.t.length - 1]))){ cur.at = Date.now(); cur.done = signedAt || 0; offIdxSave(idx); return; }   // already saved
  offAutoBusy = true;
  try {
    const list = offTiles(box, src), work = list.slice(); let fail = 0;
    const worker = async () => { while(work.length){ const u = offURL(src, work.shift());
      try { if(!(await cache.match(u))){ const r = await fetch(u); if(!r.ok) throw new Error(r.status); await cache.put(u, r); } } catch(e){ fail++; } } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if(fail > list.length/2){ offAutoFail = Date.now(); return; }   // mostly failed (signal dropped): try again a bit later
    const now = offIdx(); if(cur && cur.k !== k) await offFree(now, id, cur);   // the parcel changed: let the old pictures go
    now[id] = {at: Date.now(), s: src, k, t: list, done: signedAt || 0}; offIdxSave(now); await offPrune();
  } finally { offAutoBusy = false; } }
async function offFree(idx, id, rec){   // delete a job's pictures unless another kept job uses them
  const keep = new Set(); for(const [j, r] of Object.entries(idx)) if(j !== id) for(const t of r.t) keep.add(r.s + "|" + t);
  const cache = await caches.open(OFF_CACHE); for(const t of rec.t) if(!keep.has(rec.s + "|" + t)) await cache.delete(offURL(rec.s, t)); }
async function offDrop(id){ const idx = offIdx(), rec = idx[id]; if(!rec || !("caches" in window)) return; delete idx[id]; offIdxSave(idx); await offFree(idx, id, rec); }
async function offPrune(){ const idx = offIdx(), ids = Object.keys(idx).sort((a, b) => idx[b].at - idx[a].at);
  for(const id of ids.slice(OFF_AUTO_KEEP)) await offDrop(id);
  for(const id of ids.slice(0, OFF_AUTO_KEEP)){ let done = idx[id].done;   // a week after signing (signed here or on another device), let it go
    try { const r = await JOBS.get(id), rp = r && r.data && r.data.meta && r.data.meta.report; if(rp && rp.state === "signed") done = rp.at || done; } catch(e){}
    if(done && Date.now() - done > OFF_DONE_KEEP) await offDrop(id); } }
addEventListener("online", () => { offAutoFail = 0; autoOfflineSoon(2000); });
setTimeout(() => autoOfflineSoon(6000), 0); setTimeout(() => { if("caches" in window) offPrune(); }, 15000);   // the weekly clear-out also when nothing is opened
