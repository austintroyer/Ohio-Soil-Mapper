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
  if(simGps){ if(!me) simPlace(); view = {cx: me.x, cy: me.y, z: Math.max(view.z, 18)}; changed(); note("Simulated GPS is on — drag the blue dot to move it (Settings → This device to turn it off)"); return Promise.resolve(me); }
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
  }, err => { if(err.code === 1) locDenied = true; if(!quiet || err.code === 1) note(err.code === 1 ? "Location permission was denied — allow it in your browser settings" : "Couldn't get your location");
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
let locDenied = false;   // permission refused: don't keep asking (the Locate button / reopening the app tries again)
function autoLocate(){ if(alwaysLocate() && watchId === null && !locDenied && !(typeof simGps !== "undefined" && simGps)) startLocate(true).catch(() => {}); }
document.addEventListener("visibilitychange", () => { if(!document.hidden){ locDenied = false; autoLocate(); } });
/* the blue dot from the start, in every stage (user, 2026-12-04: Create Map didn't show it until a test hole had been shot) */
addEventListener("load", () => setTimeout(autoLocate, 300));
$("locate").addEventListener("click", () => {
  if(watchId === null) startLocate().catch(() => {});
  else if(!follow){ follow = true; if(me){ view.cx = me.x; view.cy = me.y; changed(); } setLocBtn(); }
  else stopLocate();
});

/* ---------- search: parcel #, address or coordinates ---------- */
document.body.appendChild(document.querySelector(".search"));   // out of the map layer, so its list of suggestions opens over the side panel on computers (user: "nothing ever pops up")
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
  const ctl = searchCtl = new AbortController(), t0 = Date.now(), county = $("county").value;
  $("sres").hidden = false; $("results").textContent = ""; rows = [];
  let where = county ? ` ${county} County` : " all of Ohio";
  const tick = setInterval(() => status(`Searching${where}… ${Math.round((Date.now()-t0)/1000)}s`), 500);
  status("Searching…");
  const stale = () => ctl !== searchCtl;
  try {
    if(looksLikeCoords(text)){
      const {lat, lon} = parseLatLon(text); marker = toMerc(lon, lat);
      view = {cx: marker[0], cy: marker[1], z: 18.5}; changed();
      const {rows: r, near} = await searchPoint(lat, lon, ctl.signal); if(stale()) return;
      if(r.length && !near){ await pick(r[0], false); clearSearchBox(); if(!ppOn) status(`Pinned ${lat.toFixed(5)}, ${lon.toFixed(5)} — picked the parcel there.`); setTimeout(() => $("sres").hidden = true, 1800); }
      else status(`Pinned ${lat.toFixed(5)}, ${lon.toFixed(5)}.` + (r.length ? " No parcel right at the point — tap one to pick it." : ""));
      return;
    }
    const hasLetters = /[A-Za-z]{2,}/.test(text), startsNum = /^\d+[A-Za-z]?\s+\S/.test(text), isPin = !/\s/.test(text.trim()) && /\d/.test(text) || !hasLetters;
    let out = [], more = false;
    if(isPin){
      if(county){ const r = await search(text, "parcel", county, ctl.signal); if(stale()) return; out = r.rows.map(parcelRow); more = r.more; }
      else { where = " every county's parcel numbers"; const r = await pinSearch(text, ctl.signal); if(stale()) return; out = await ownerRows(r, ctl); if(stale()) return; }
    } else if(startsNum){
      where = " Ohio addresses"; const r = await addressSearch(text, ctl.signal); if(stale()) return;
      out = (r || []).map(addrRow);
      if(!out.length && county){ where = ` ${county} County parcels`; const p = await search(text, "address", county, ctl.signal); if(stale()) return; out = p.rows.map(parcelRow); more = p.more; }
    } else {
      where = county ? ` owners in ${county} County` : " owners in all of Ohio";
      const [own, adr] = await Promise.all([ownerSearch(text, county, ctl.signal), county ? search(text, "address", county, ctl.signal).catch(e => { if(e.name === "AbortError") throw e; return {rows: []}; }) : {rows: []}]);
      if(stale()) return; out = [...await ownerRows(own, ctl), ...adr.rows.map(parcelRow)]; if(stale()) return;
    }
    rows = out; renderResults();
    if(!out.length) status(isPin ? `No parcel # like that${county ? " in " + county + " County" : " in Ohio"}.` :
      startsNum ? `No address found${county ? "" : " — check the number and street, or pick the county to search its parcel records"}.` :
      `No owner found${county ? " in " + county + " County" : ""} — type the last name first (e.g. Troyer Steven), or fewer words.`, true);
    else { status(`${out.length} match${out.length > 1 ? "es" : ""}${more || out.length >= 150 ? " (first " + out.length + " — add more words or pick a county)" : ""} — tap to pick`);
      if(out.length === 1){ await out[0].go(); if(!stale() && !$("status").classList.contains("err")) $("sres").hidden = true; } }
  } catch(err){ if(err.name !== "AbortError") status(/fetch/i.test(err.message) ? "Couldn't reach the search service — check your signal." : err.message, true); }
  finally { clearInterval(tick); }
});
/* result rows: {t: title, m: details, k: kind, go: pick it} */
const niceAddr = raw => { const sp = situsParts(raw); return [sp.street, sp.line2.replace(/, OH\b/, "")].filter(Boolean).join(", "); };
const parcelRow = a => ({k: "Parcel", t: a.LocalParcelID || "(no ID)", m: [titleCase(a.County), niceAddr(a.SitusAddressAll), a.LandArea != null ? Number(a.LandArea).toFixed(2) + " ac" : ""].filter(Boolean).join(" · "), go: () => pick(a, true)});
const addrRow = r => ({k: "Address", t: r.label, m: r.sub, go: () => pickAt(r.lat, r.lon, r.label)});
async function ownerRows(list, ctl){
  if(!list.length) return [];
  const got = await ownerParcels(list, ctl.signal).catch(e => { if(e.name === "AbortError") throw e; return new Map(); });
  return list.map(o => { const a = got.get(o.COUNTY + "|" + o.PIN), yr = o.CurrentTo ? new Date(o.CurrentTo).getFullYear() : "";
    return {k: "Owner", t: [o.OWNER1, o.OWNER2].filter(Boolean).map(clean).join(" / ") || "(no owner name)",
      m: [o.COUNTY, o.PIN, a ? niceAddr(a.SitusAddressAll) : "", o.ASSR_ACRES ? Number(o.ASSR_ACRES).toFixed(2) + " ac" : "", yr ? `owner as of ${yr}` : ""].filter(Boolean).join(" · "),
      go: () => a ? pick(a, true) : pickPin(o)}; }); }
async function pickAt(lat, lon, label){   // an address point → the parcel it sits on
  marker = toMerc(lon, lat); view = {cx: marker[0], cy: marker[1], z: Math.max(view.z, 18.5)}; changed();
  status(`Finding the parcel at ${label}…`);
  const {rows: r, near} = await searchPoint(lat, lon);
  if(r.length && !near){ await pick(r[0], true); if(!ppOn) status(`Picked the parcel at ${label}.`); return; }
  rows = r.map(parcelRow); renderResults(); $("sres").hidden = false;
  status(r.length ? `${label} isn't inside a parcel — tap the nearest one below, or tap it on the map.` : `No parcel found at ${label} — tap it on the map.`, true); }
async function pickPin(o){   // owner/parcel # result whose parcel wasn't matched yet
  const j = await post(PARCELS, {where: `County = '${sq(o.COUNTY)}' AND LocalParcelID = '${sq(String(o.PIN))}'`, outFields: FIELDS.join(","), returnGeometry: "false"});
  const a = ((j.features || [])[0] || {}).attributes; if(a){ await pick(a, true); return; }
  const g = await post(ODNR_PARCELS, {...(o.OBJECTID ? {objectIds: o.OBJECTID} : {where: `COUNTY = '${sq(o.COUNTY)}' AND PIN = '${sq(String(o.PIN))}'`}), returnGeometry: "true", outSR: 4326, outFields: "OBJECTID"});
  const ring = (((g.features || [])[0] || {}).geometry || {}).rings; if(!ring){ status("Couldn't find that parcel's outline", true); return; }
  const pts = ring[0], lon = pts.reduce((s, p) => s + p[0], 0)/pts.length, lat = pts.reduce((s, p) => s + p[1], 0)/pts.length;
  await pickAt(lat, lon, o.PIN); }
const markCounty = () => $("county").classList.toggle("empty", !$("county").value);
markCounty();
$("county").addEventListener("change", () => { markCounty(); $("f").classList.remove("need"); if($("status").classList.contains("err") && $("q").value.trim()) $("f").requestSubmit(); });
$("q").addEventListener("input", () => { if(!$("q").value){ $("sres").hidden = true; } });
function openSearch(noFocus){ document.body.classList.add("searching"); layoutToolbar(); $("searchBtn").setAttribute("aria-expanded", "true"); if(noFocus === true) return; setTimeout(() => { $("q").focus(); $("q").select(); }, 30); }
function closeSearch(){ if(typeof ppOn !== "undefined" && ppOn && !wideJob()){ $("sres").hidden = true; $("q").blur(); return; }   // phones picking parcels: the search and its Select parcel note stay up
  document.body.classList.remove("searching"); layoutToolbar(); $("searchBtn").setAttribute("aria-expanded", "false"); $("sres").hidden = true; $("q").blur(); }
$("map").addEventListener("pointerdown", () => { if(document.body.classList.contains("searching")) closeSearch(); });   // tap the map = put the search away (user)
$("searchBtn").addEventListener("click", () => document.body.classList.contains("searching") ? closeSearch() : openSearch());
$("q").addEventListener("keydown", ev => { if(ev.key === "Escape") closeSearch(); });
$("q").addEventListener("focus", () => { if(rows.length) $("sres").hidden = false; });
document.addEventListener("keydown", ev => { if(ev.key === "Escape") $("sres").hidden = true; });
const RICON = {Address: '<path d="M12 21s6-6.2 6-10.8A6 6 0 0 0 6 10.2C6 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="10.2" r="2.2" fill="currentColor"/>',
  Parcel: '<path d="M4.5 7.5l9-3.5 6 5-2.5 10.5-10.5-1.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  Owner: '<circle cx="12" cy="8.3" r="3.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4.8 20c.9-3.9 3.7-6 7.2-6s6.3 2.1 7.2 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'};
function boldStart(t, typed){   // the part of the title that matches what was typed, in bold (ignoring case, spaces and punctuation)
  const want = String(typed || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); let n = 0, i = 0;
  if(want) for(; i < t.length && n < want.length; i++){ const c = t[i].toUpperCase(); if(!/[A-Z0-9]/.test(c)) continue; if(c !== want[n]) return [document.createTextNode(t)]; n++; }
  if(!want || n < want.length) return [document.createTextNode(t)];
  const b = document.createElement("b"); b.textContent = t.slice(0, i); return [b, document.createTextNode(t.slice(i))]; }
function renderResults(typed){
  const ul = $("results"); ul.textContent = "";
  rows.forEach(r => { const li = document.createElement("li"), b = document.createElement("button"); b.type = "button"; b.className = "rrow";
    const ic = document.createElement("span"); ic.className = "ric"; ic.title = r.k; ic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${RICON[r.k] || RICON.Parcel}</svg>`;
    const tx = document.createElement("span"), p = document.createElement("span"), m = document.createElement("span");
    p.className = "pid"; p.append(...boldStart(r.t, typed)); m.className = "meta"; m.textContent = r.m; tx.className = "rtx"; tx.append(p, " ", m);
    b.setAttribute("aria-label", `${r.k}: ${r.t}, ${r.m}`); b.append(ic, tx);
    b.addEventListener("click", async () => { $("sres").hidden = true; try { await r.go(); } catch(e){ status(e.message, true); $("sres").hidden = false; } }); li.append(b); ul.append(li); });
}
function fitParcels(fs){ const b = bbox(fs.flatMap(f => f.rings)), p = Math.max(b[2]-b[0], b[3]-b[1])*0.35 + 40; fit([b[0]-p, b[1]-p, b[2]+p, b[3]+p], 19.5); }
/* the search box empties once it has done its job (user, 2026-12-04: "it never clears") — a result picked, or another job opened */
function clearSearchBox(){ const q = $("q"); if(!q) return; q.value = ""; try { clearTimeout(SUG.timer); SUG.seq++; } catch(e){} }
async function pick(a, zoom){
  let f = store.parcels.get(a.OBJECTID);
  if(!f){ try { const j = await post(PARCELS, {objectIds: a.OBJECTID, outFields: FIELDS.join(","), returnGeometry:"true", outSR: 102100});
      const g = (j.features||[])[0]; if(g && g.geometry) f = addPoly(store.parcels, a.OBJECTID, g.attributes, g.geometry.rings); } catch(e){ status(e.message, true); } }
  if(!f) return;
  if(ppOn || curMode() === "job"){   /* Job info tab: a result only takes you there; with Select parcel on, clicking parcels on the map picks them */
    marker = [(f.bb[0] + f.bb[2])/2, (f.bb[1] + f.bb[3])/2]; const cl = mouseMode ? "click" : "tap";
    fitParcels([f]); clearSearchBox(); status(`Found it — double-${cl} the parcel to select it.`); if(document.body.classList.contains("searching")) setTimeout(closeSearch, 600); return; }
  const before = snap(); selected.set(f.id, f); subjectChanged(f); commit(before); clearSearchBox();
  if(zoom) fitParcels([f]); else schedule();
  if(zoom && document.body.classList.contains("searching")) setTimeout(closeSearch, 600);   // picked from the search: put the search away
}
