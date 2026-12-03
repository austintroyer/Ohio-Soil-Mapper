/* ---------- my location ---------- */
let watchId = null, me = null, follow = false, firstFix = null;
function drawMe(e, r){
  if(!me) return;
  const sx = (me.x - e[0])/r, sy = (e[3] - me.y)/r, rad = me.acc/Math.cos(me.lat*Math.PI/180)/r;
  ctx.setLineDash([]);
  if(rad > 8){ ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI*2); ctx.fillStyle = "rgba(29,111,232,.16)"; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = "rgba(29,111,232,.6)"; ctx.stroke(); }
  ctx.beginPath(); ctx.arc(sx, sy, me.fake ? 11 : 8, 0, Math.PI*2); ctx.fillStyle = "#1d6fe8"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
  if(me.fake){ ctx.font = "800 12px Figtree, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(0,0,0,.75)"; ctx.strokeText("TEST GPS — drag me", sx, sy - 18); ctx.fillStyle = "#fff"; ctx.fillText("TEST GPS — drag me", sx, sy - 18); ctx.textAlign = "start"; }
}
function setLocBtn(){ const b = $("locate"); b.classList.toggle("on", watchId !== null && !follow); b.classList.toggle("follow", watchId !== null && follow);
  b.setAttribute("aria-label", watchId === null ? "Show my location" : follow ? "Stop following my location" : "Turn off my location"); }
function startLocate(quiet){   // quiet = the always-on location on phones: no messages, and the map only jumps to you if nothing is drawn yet
  if(simGps && quiet) return Promise.resolve(me);
  if(simGps){ if(!me) simPlace(); view = {cx: me.x, cy: me.y, z: Math.max(view.z, 18)}; changed(); note("Simulated GPS is on — drag the blue dot to move it (⋯ menu to turn it off)"); return Promise.resolve(me); }
  if(!navigator.geolocation){ note("Location isn't available in this browser"); return Promise.reject(new Error("no geolocation")); }
  if(watchId !== null) return me ? Promise.resolve(me) : firstFix.promise;
  let res, rej; firstFix = {promise: new Promise((a, b) => { res = a; rej = b; })};
  if(!quiet) note("Finding your location…");
  watchId = navigator.geolocation.watchPosition(p => {
    const [x, y] = toMerc(p.coords.longitude, p.coords.latitude), first = !me;
    me = {x, y, acc: p.coords.accuracy || 0, lat: p.coords.latitude, lon: p.coords.longitude};
    if(first){ if(!quiet || !items.length){ view = {cx: x, cy: y, z: Math.max(view.z, 18)}; changed(); } if(!quiet) note(`Located — accurate to about ${Math.round(me.acc*3.28)} ft`); res(me); }
    else if(follow){ view.cx = x; view.cy = y; changedSoon(); }
    schedule();
  }, err => { note(err.code === 1 ? "Location permission was denied — allow it in your browser settings" : "Couldn't get your location");
    stopLocate(); rej(new Error(err.message || "location error")); },
  {enableHighAccuracy: true, maximumAge: 3000, timeout: 30000});
  follow = !quiet; setLocBtn();
  return firstFix.promise;
}
function stopLocate(){ if(watchId !== null) navigator.geolocation.clearWatch(watchId); watchId = null; me = simGps ? me : null; follow = false; setLocBtn(); schedule(); }
/* phones and tablets: always full screen (user). Browsers only allow it from a tap, so the first tap goes full screen,
   and any tap after the phone drops out of it (back gesture, file picker, switching apps) goes back in. The installed app opens full screen (manifest). */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
function forceFull(){ if(!matchMedia("(pointer: coarse)").matches || fsEl()) return;
  if(matchMedia("(display-mode: fullscreen)").matches) return;
  const d = document.documentElement, req = d.requestFullscreen || d.webkitRequestFullscreen; if(!req) return;   // iPhone Safari has no full screen for pages: Add to Home Screen instead
  try { const p = req.call(d, {navigationUI: "hide"}); if(p && p.catch) p.catch(() => {}); } catch(e){} }
document.addEventListener("click", forceFull, true);
document.addEventListener("touchend", forceFull, true);
/* phones and tablets: location is always on (user) — start at load, and again when the app comes back to the front */
const alwaysLocate = () => matchMedia("(pointer: coarse)").matches;
function autoLocate(){ if(alwaysLocate() && watchId === null && !simGps) startLocate(true).catch(() => {}); }
document.addEventListener("visibilitychange", () => { if(!document.hidden) autoLocate(); });
$("locate").addEventListener("click", () => {
  if(watchId === null) startLocate().catch(() => {});
  else if(!follow){ follow = true; if(me){ view.cx = me.x; view.cy = me.y; changed(); } setLocBtn(); }
  else stopLocate();
});

/* ---------- search: parcel #, address or coordinates ---------- */
let rows = [], searchCtl = null;
const looksLikeAddress = t => /[A-Za-z]{3,}/.test(t);
const looksLikeCoords = t => /°/.test(t) || /^\s*-?\d{1,3}\.\d+\s*[,\s]\s*-?\d{1,3}\.\d+\s*$/.test(t);
function countyInView(){
  if(view.z < 8.5) return "";
  for(const c of store.counties.values()) if(pip(c.rings, view.cx, view.cy)) return titleCase(c.a.name || "");
  return "";
}
$("f").addEventListener("submit", async ev => {
  ev.preventDefault(); $("q").blur();
  const text = $("q").value.trim(); if(!text) return;
  if(searchCtl) searchCtl.abort();
  const ctl = searchCtl = new AbortController(), t0 = Date.now();
  $("sres").hidden = false; $("results").textContent = ""; rows = [];
  let where = "";
  const tick = setInterval(() => status(`Searching${where}… ${Math.round((Date.now()-t0)/1000)}s`), 500);
  status("Searching…");
  try {
    if(looksLikeCoords(text)){
      const {lat, lon} = parseLatLon(text); marker = toMerc(lon, lat);
      view = {cx: marker[0], cy: marker[1], z: 18.5}; changed();
      const {rows: r, near} = await searchPoint(lat, lon, ctl.signal); if(ctl !== searchCtl) return;
      if(r.length && !near){ await pick(r[0], false); status(`Pinned ${lat.toFixed(5)}, ${lon.toFixed(5)} — picked the parcel there.`); setTimeout(() => $("sres").hidden = true, 1800); }
      else status(`Pinned ${lat.toFixed(5)}, ${lon.toFixed(5)}.` + (r.length ? " No parcel right at the point — tap one to pick it." : ""));
      return;
    }
    const picked = $("county").value;
    if(!picked){ status("Pick a county first, then search.", true); $("f").classList.add("need"); $("county").focus(); try { $("county").showPicker(); } catch(e){} return; }
    const first = looksLikeAddress(text) ? "address" : "parcel", second = first === "address" ? "parcel" : "address";
    const plan = [[first, picked], [second, picked]];
    let r = [], more = false, used = null;
    for(const [mode, county] of plan){
      if(mode === "address" && !/[A-Za-z]/.test(text)) continue;
      where = county ? ` ${county} County` : " all of Ohio";
      ({rows: r, more} = await search(text, mode, county, ctl.signal)); if(ctl !== searchCtl) return;
      if(r.length){ used = [mode, county]; break; }
    }
    rows = r; renderResults();
    if(!r.length) status(`No matches in ${picked} County. Try fewer words, part of the number, or check the county.`, true);
    else { status(`${r.length} match${r.length > 1 ? "es" : ""} ${used[1] ? "in " + used[1] + " County" : "in Ohio"}${more ? ` (first ${MAX})` : ""} — tap to pick`);
      if(r.length === 1){ await pick(r[0], true); $("sres").hidden = true; } }
  } catch(err){ if(err.name !== "AbortError") status(/fetch/i.test(err.message) ? "Couldn't reach the parcel service — check your signal." : err.message, true); }
  finally { clearInterval(tick); }
});
const markCounty = () => $("county").classList.toggle("empty", !$("county").value);
markCounty();
$("county").addEventListener("change", () => { markCounty(); $("f").classList.remove("need"); if($("status").classList.contains("err") && $("q").value.trim()) $("f").requestSubmit(); });
$("q").addEventListener("input", () => { if(!$("q").value){ $("sres").hidden = true; } });
function openSearch(){ document.body.classList.add("searching"); layoutToolbar(); $("searchBtn").setAttribute("aria-expanded", "true"); setTimeout(() => { $("q").focus(); $("q").select(); }, 30); }
function closeSearch(){ document.body.classList.remove("searching"); layoutToolbar(); $("searchBtn").setAttribute("aria-expanded", "false"); $("sres").hidden = true; $("q").blur(); }
$("map").addEventListener("pointerdown", () => { if(document.body.classList.contains("searching")) closeSearch(); });   // tap the map = put the search away (user)
$("searchBtn").addEventListener("click", () => document.body.classList.contains("searching") ? closeSearch() : openSearch());
$("q").addEventListener("keydown", ev => { if(ev.key === "Escape") closeSearch(); });
$("q").addEventListener("focus", () => { if(rows.length) $("sres").hidden = false; });
document.addEventListener("keydown", ev => { if(ev.key === "Escape") $("sres").hidden = true; });
function renderResults(){
  const ul = $("results"); ul.textContent = "";
  rows.forEach(a => { const li = document.createElement("li"), b = document.createElement("button"); b.type = "button";
    const p = document.createElement("div"); p.className = "pid"; p.textContent = a.LocalParcelID || "(no ID)";
    const m = document.createElement("div"); m.className = "meta"; m.textContent = [titleCase(a.County), clean(a.SitusAddressAll), a.LandArea != null ? Number(a.LandArea).toFixed(2) + " ac" : ""].filter(Boolean).join(" · ");
    b.append(p, m); b.addEventListener("click", () => { pick(a, true); $("sres").hidden = true; }); li.append(b); ul.append(li); });
}
function fitParcels(fs){ const b = bbox(fs.flatMap(f => f.rings)), p = Math.max(b[2]-b[0], b[3]-b[1])*0.35 + 40; fit([b[0]-p, b[1]-p, b[2]+p, b[3]+p], 19.5); }
async function pick(a, zoom){
  let f = store.parcels.get(a.OBJECTID);
  if(!f){ try { const j = await post(PARCELS, {objectIds: a.OBJECTID, outFields: FIELDS.join(","), returnGeometry:"true", outSR: 102100});
      const g = (j.features||[])[0]; if(g && g.geometry) f = addPoly(store.parcels, a.OBJECTID, g.attributes, g.geometry.rings); } catch(e){ status(e.message, true); } }
  if(!f) return;
  const before = snap(); selected.set(f.id, f); subjectChanged(f); commit(before);
  if(zoom) fitParcels([f]); else schedule();
  if(zoom && document.body.classList.contains("searching")) setTimeout(closeSearch, 600);   // picked from the search: put the search away
}
