/* ============================ Job Map (user, 2026-12-04) ============================
   A map of all the evaluator's jobs, from the Jobs page (side menu: Job Map, under All Jobs; phones: the map button in the title bar).
   Each job is a pin — at its first test hole, else its subject parcel, else its address (looked up in Ohio's address points, kept in
   KEY-jmgeo). Pin colours: not visited yet (no test holes) red, in progress blue, completed (signed) green. Show: Not visited yet (default),
   Completed or All. Tap pins to pick the stops in order (a small list on the right), then "Open in Google Maps" opens directions from where you are through them
   (Google takes about 10 stops per link, so more are split into several routes). A street map (OpenStreetMap) or the Ohio aerial. */
const JM_GEO_KEY = KEY + "-jmgeo", JM_STOPS = 10;
/* the street map: OpenStreetMap's own map (modern, like Google's; the USGS one looked like an old atlas — user). Free with the credit shown;
   fine for a handful of evaluators — a paid tile plan (same look) once many use the app. */
const JM_BASE = {street: {max: 19, url: (z, y, x) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, attr: "© OpenStreetMap contributors", link: "https://www.openstreetmap.org/copyright"},
  aerial: {max: 19, url: (z, y, x) => `https://maps.ohio.gov/image/rest/services/osip_most_current_cache/MapServer/tile/${z}/${y}/${x}`, attr: "Imagery © OGRIP OSIP"}};
const JM_COL = {todo: "#d9480f", prog: "#1d58b0", done: "#1d8a3e"}, JM_LBL = {todo: "Not visited yet", prog: "In progress", done: "Completed"};
let jm = {v: null, show: "todo", base: "street", jobs: [], sel: [], tiles: new Map(), raf: 0, moved: false, me: null, watch: null};
try { jm.show = localStorage.getItem(KEY + "-jmshow") || "todo"; jm.base = localStorage.getItem(KEY + "-jmbase") || "street"; } catch(e){}
const jmGeo = () => { try { return JSON.parse(localStorage.getItem(JM_GEO_KEY) || "{}") || {}; } catch(e){ return {}; } };
const jmRes = z => 2*O/256/2**z;
function jmWhere(r){ const d = r.data || {}, m = d.meta || {};
  const h = (d.items || []).find(i => i.type === "pin" && (i.kind || "hole") === "hole" && !i.priv && i.pts && i.pts[0]);
  if(h) return {lon: h.pts[0][0], lat: h.pts[0][1]};
  const s = (d.subject || [])[0]; if(s && s.rings && s.rings[0] && s.rings[0].length){ const ring = s.rings[0]; let x = 0, y = 0; for(const p of ring){ x += p[0]; y += p[1]; } return {lon: x/ring.length, lat: y/ring.length}; }
  const a = [m.address, m.address2].filter(Boolean).join(" "); const g = a && jmGeo()[a.toUpperCase()]; if(g) return {lon: g[1], lat: g[0]};
  return a ? {addr: a} : null; }
function jmState(r){ const d = r.data || {}, m = d.meta || {};
  if(jobStatus(m).done) return "done";
  return (d.items || []).some(i => i.type === "pin" && (i.kind || "hole") === "hole" && !i.priv) ? "prog" : "todo"; }
async function openJobMap(){
  if(typeof jsCloseDrawers === "function") jsCloseDrawers();
  await jobsSaveCurrent();
  const all = (await JOBS.all()).filter(r => !r.deleted && r.data && !(typeof ACC !== "undefined" && ACC.user && r.owner && r.owner !== ACC.user.id));
  jm.jobs = all.map(r => ({id: r.id, name: ncAddr(r.name || jobName(r.data.meta || {})), m: recMeta(r), st: jmState(r), at: jmWhere(r)}));
  jm.sel = jm.sel.filter(id => jm.jobs.some(j => j.id === id));
  $("jmDlg").hidden = false; jm.moved = false; jmBar(); jmFit(); jmDraw(); jmFoot(); jmLookup(); jmLocate(); }
/* your own spot: a little blue dot (user, 2026-12-04) — the app's GPS fix if it has one, else asked for while the Job Map is open */
function jmLocate(){ if(typeof me !== "undefined" && me && me.lat != null && !me.fake){ jm.me = {lat: me.lat, lon: me.lon}; jmSoon(); }
  if(!navigator.geolocation || jm.watch != null) return;
  try { jm.watch = navigator.geolocation.watchPosition(p => { jm.me = {lat: p.coords.latitude, lon: p.coords.longitude}; jmSoon(); }, () => {}, {enableHighAccuracy: false, maximumAge: 60000, timeout: 20000}); } catch(e){} }
function jmStopLocate(){ if(jm.watch != null){ try { navigator.geolocation.clearWatch(jm.watch); } catch(e){} jm.watch = null; } }
function jmShown(){ return jm.jobs.filter(j => j.at && j.at.lat != null && (jm.show === "all" || j.st === jm.show)); }
function jmBar(){ for(const b of $("jmShow").querySelectorAll("input")) b.checked = b.value === jm.show;
  $("jmBase").textContent = jm.base === "street" ? "Aerial" : "Street map"; const B = JM_BASE[jm.base]; $("jmAttr").innerHTML = B.link ? `<a href="${B.link}" target="_blank" rel="noopener">${esc(B.attr)}</a>` : esc(B.attr); }
function jmFit(){ const W = $("jmMap").clientWidth || innerWidth, H = $("jmMap").clientHeight || innerHeight, ps = jmShown().map(j => toMerc(j.at.lon, j.at.lat));
  if(!ps.length){ const c = toMerc(-82.7, 40.3); jm.v = {cx: c[0], cy: c[1], z: 7}; return; }
  const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  // room around the pins: the Aerial button (left), the + / − buttons (right), the pin's own height (top), the route tip (bottom)
  const card = $("jmFoot").querySelector(".jmcard"), L = 64, R = 120, T = 70, Bm = card ? Math.min(H/2, card.offsetHeight + 40) : 60, z = Math.max(6, Math.min(15, Math.log2(2*O/256/Math.max(bw/Math.max(80, W - L - R), bh/Math.max(80, H - T - Bm), 1e-9)))), r = jmRes(z);
  jm.v = {cx: (Math.max(...xs) + Math.min(...xs))/2 + (R - L)/2*r, cy: (Math.max(...ys) + Math.min(...ys))/2 + (Bm - T)/2*r, z}; }
const jmScr = (x, y) => { const r = jmRes(jm.v.z), M = $("jmMap"); return [M.clientWidth/2 + (x - jm.v.cx)/r, M.clientHeight/2 - (y - jm.v.cy)/r]; };
function jmSoon(){ if(!jm.raf) jm.raf = requestAnimationFrame(() => { jm.raf = 0; jmDraw(); }); }
function jmDraw(){ if($("jmDlg").hidden || !jm.v) return; const M = $("jmMap"), W = M.clientWidth, H = M.clientHeight, B = JM_BASE[jm.base];
  // tiles: the zoom nearest the view (never past what the map has), stretched to fit in between
  const tz = Math.max(0, Math.min(B.max, Math.round(jm.v.z))), ts = 2*O/2**tz, px = ts/jmRes(jm.v.z), r = jmRes(jm.v.z);
  const x0 = jm.v.cx - W/2*r, x1 = jm.v.cx + W/2*r, y0 = jm.v.cy - H/2*r, y1 = jm.v.cy + H/2*r, n = 2**tz;
  const want = new Set(), T = $("jmTiles");
  for(let ty = Math.max(0, Math.floor((O - y1)/ts)); ty <= Math.min(n - 1, Math.floor((O - y0)/ts)); ty++)
    for(let tx = Math.max(0, Math.floor((x0 + O)/ts)); tx <= Math.min(n - 1, Math.floor((x1 + O)/ts)); tx++){
      const k = `${jm.base}/${tz}/${ty}/${tx}`; want.add(k); let im = jm.tiles.get(k);
      if(!im){ im = new Image(); im.alt = ""; im.draggable = false; im.className = "jmt"; im.onerror = () => { im.style.visibility = "hidden"; }; im.src = B.url(tz, ty, tx); jm.tiles.set(k, im); T.append(im); }
      const [sx, sy] = jmScr(tx*ts - O, O - ty*ts); im.style.transform = `translate(${sx}px,${sy}px)`; im.style.width = im.style.height = (px + 0.6) + "px"; }
  for(const [k, im] of jm.tiles) if(!want.has(k)){ im.remove(); jm.tiles.delete(k); }
  jmCounties(W, H, r);
  // pins (the picked ones numbered in route order)
  const shown = jmShown(), P = $("jmPins"), labels = jm.v.z >= 12 || shown.length <= 15; let h = "";   // names beside the pins when there are few, or close in
  for(const j of shown){ const [sx, sy] = jmScr(...toMerc(j.at.lon, j.at.lat)); if(sx < -40 || sy < -40 || sx > W + 40 || sy > H + 60) continue;
    const k = jm.sel.indexOf(j.id);
    h += `<button type="button" class="jpin${k >= 0 ? " on" : ""}" data-jid="${esc(j.id)}" style="transform:translate(${Math.round(sx)}px,${Math.round(sy)}px)" aria-label="${esc(j.name)} — ${JM_LBL[j.st]}${k >= 0 ? ", stop " + (k + 1) : ""}" aria-pressed="${k >= 0}">` +
      `<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31s10-11.2 10-18.5A10 10 0 0 0 2 12.5C2 19.8 12 31 12 31z" fill="${JM_COL[j.st]}" stroke="#fff" stroke-width="2"/></svg>` +
      `<i>${k >= 0 ? k + 1 : ""}</i>${labels ? `<span>${esc(j.name)}</span>` : ""}</button>`; }
  if(jm.me){ const [mx, my] = jmScr(...toMerc(jm.me.lon, jm.me.lat)); if(mx > -20 && my > -20 && mx < W + 20 && my < H + 20) h = `<span class="jmme" style="transform:translate(${Math.round(mx)}px,${Math.round(my)}px)" aria-label="You are here"></span>` + h; }
  P.innerHTML = h; }
/* the picked stops: a list in the bottom-left corner of the map (user, 2026-12-04 — no Open job) */
/* county lines and names, bold over the map (user, 2026-12-04: much more noticeable) — the statewide counties the app already has */
function jmCounties(W, H, r){ const cv = $("jmCty"), dpr = devicePixelRatio || 1; if(cv.width !== Math.round(W*dpr) || cv.height !== Math.round(H*dpr)){ cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); }
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if(typeof store === "undefined" || !store.counties.size) return;
  const e = [jm.v.cx - W/2*r, jm.v.cy - H/2*r, jm.v.cx + W/2*r, jm.v.cy + H/2*r], aer = jm.base === "aerial", col = aer ? "#ffe14d" : "#166534", halo = aer ? "rgba(0,0,0,.75)" : "rgba(255,255,255,.9)";
  const S = p => [(p[0] - e[0])/r, (e[3] - p[1])/r], seen = [];
  g.beginPath(); for(const c of store.counties.values()){ if(!vis(c.bb, e)) continue; for(const ln of c.rings){ ln.forEach((p, i) => { const [x, y] = S(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); } }
  g.lineJoin = "round"; g.strokeStyle = halo; g.lineWidth = 5.5; g.stroke(); g.strokeStyle = col; g.lineWidth = 2.75; g.stroke();
  const size = jm.v.z < 8 ? 13 : 17; g.font = `800 ${size}px Figtree, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for(const c of store.counties.values()){ if(!vis(c.bb, e)) continue; const p = jm.v.z < 11 ? c.c : viewLabelPoint({lab: c.c, bb: c.bb, rings: c.rings}, e, r, false); if(!p) continue;
    const [x, y] = S(p), t = String(c.a.name || "").toUpperCase() + (jm.v.z < 11 ? "" : " COUNTY"), w = g.measureText(t).width;
    if(x < w/2 || x > W - w/2 || y < 10 || y > H - 10 || seen.some(q => Math.abs(q[0] - x) < (w + q[2])/2 + 6 && Math.abs(q[1] - y) < size + 4)) continue; seen.push([x, y, w]);
    g.lineWidth = 4; g.strokeStyle = halo; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); } }
function jmFoot(){ const stops = jm.sel.map(id => jm.jobs.find(j => j.id === id)).filter(Boolean), F = $("jmFoot");
  F.classList.toggle("empty", !stops.length);
  if(!stops.length){ F.innerHTML = `<p class="jmtip">Tap jobs to plan a route</p>`; return; }
  const routes = []; for(let i = 0; i < stops.length; i += JM_STOPS) routes.push([i, Math.min(stops.length, i + JM_STOPS)]);
  F.innerHTML = `<div class="jmcard"><h4>Route · ${stops.length} stop${stops.length > 1 ? "s" : ""}</h4><ol class="jmstops">${stops.map((j, i) => `<li><b>${i + 1}</b><span class="jmn" title="${esc(j.name)}">${esc(j.name)}</span><button type="button" data-jrm="${esc(j.id)}" aria-label="Take ${esc(j.name)} off the route">✕</button></li>`).join("")}</ol>` +
    routes.map(([a, b], k) => `<button type="button" class="btn sm jmgo" data-jroute="${k}" title="Directions in Google Maps from where you are">${routes.length > 1 ? `Route ${k + 1} (${a + 1}–${b})` : "Open in Google Maps"}</button>`).join("") +
    `<button type="button" class="jmclr" data-jclear="1">Clear</button></div>`; }
function jmRouteURL(k){ const stops = jm.sel.map(id => jm.jobs.find(j => j.id === id)).filter(Boolean), pt = j => `${j.at.lat.toFixed(6)},${j.at.lon.toFixed(6)}`;
  const a = k*JM_STOPS, part = stops.slice(a, a + JM_STOPS), from = k ? stops[a - 1] : null;
  const q = new URLSearchParams({api: "1", destination: pt(part[part.length - 1]), travelmode: "driving"});
  if(from) q.set("origin", pt(from)); if(part.length > 1) q.set("waypoints", part.slice(0, -1).map(pt).join("|"));
  return "https://www.google.com/maps/dir/?" + q.toString().replace(/%2C/g, ",").replace(/%7C/g, "|"); }
async function jmLookup(){   // jobs known only by their address: find them in Ohio's address points (once; kept on the device)
  const need = jm.jobs.filter(j => j.at && j.at.addr), geo = jmGeo(); let found = 0;
  jmMsg(need.length ? `Finding ${need.length} job${need.length > 1 ? "s" : ""} by address…` : "");
  for(const j of need){ if($("jmDlg").hidden) return;
    try { const r = navigator.onLine ? await addressSearch(j.at.addr) : null, hit = r && r[0];
      if(hit){ geo[j.at.addr.toUpperCase()] = [hit.lat, hit.lon]; j.at = {lat: hit.lat, lon: hit.lon}; found++; try { localStorage.setItem(JM_GEO_KEY, JSON.stringify(geo)); } catch(e){} jmSoon(); } } catch(e){} }
  if(found && !jm.moved){ jmFit(); jmDraw(); }   // the jobs found by address come into view too
  const none = jm.jobs.filter(j => !j.at || j.at.addr).length;
  jmMsg(none ? `${none} job${none > 1 ? "s aren't" : " isn't"} on the map yet — no test hole, parcel or address that could be found.` : ""); }
function jmMsg(t){ const m = $("jmMsg"); m.textContent = t; m.hidden = !t; }
// moving the map: drag, pinch, wheel, the + / − buttons
{ const M = () => $("jmMap"), pts = new Map(); let g = null;
  const zoomAt = (z, sx, sy) => { jm.moved = true; const M0 = M(), r0 = jmRes(jm.v.z); z = Math.max(5, Math.min(20, z)); const r1 = jmRes(z);
    const mx = jm.v.cx + (sx - M0.clientWidth/2)*r0, my = jm.v.cy - (sy - M0.clientHeight/2)*r0;
    jm.v = {cx: mx - (sx - M0.clientWidth/2)*r1, cy: my + (sy - M0.clientHeight/2)*r1, z}; jmSoon(); };
  $("jmMap").addEventListener("pointerdown", ev => { const b = M().getBoundingClientRect(); pts.set(ev.pointerId, [ev.clientX - b.left, ev.clientY - b.top]);
    try { M().setPointerCapture(ev.pointerId); } catch(e){}
    const p = [...pts.values()]; g = p.length === 1 ? {kind: "pan", x: p[0][0], y: p[0][1], v: {...jm.v}, moved: 0, pin: ev.target.closest(".jpin")} : {kind: "pinch", d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), z: jm.v.z, moved: 99}; });
  $("jmMap").addEventListener("pointermove", ev => { if(!pts.has(ev.pointerId) || !g) return; const b = M().getBoundingClientRect(); pts.set(ev.pointerId, [ev.clientX - b.left, ev.clientY - b.top]);
    const p = [...pts.values()];
    if(g.kind === "pan" && p.length === 1){ const dx = p[0][0] - g.x, dy = p[0][1] - g.y, r = jmRes(g.v.z); g.moved = Math.max(g.moved, Math.hypot(dx, dy));
      if(g.moved > 6){ jm.moved = true; jm.v = {...g.v, cx: g.v.cx - dx*r, cy: g.v.cy + dy*r}; jmSoon(); } }
    else if(g.kind === "pinch" && p.length >= 2){ const d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); if(g.d > 0) zoomAt(g.z + Math.log2(d/g.d), (p[0][0] + p[1][0])/2, (p[0][1] + p[1][1])/2); } });
  const up = ev => { if(!pts.has(ev.pointerId)) return; pts.delete(ev.pointerId);
    if(g && g.kind === "pan" && g.moved <= 6 && g.pin && !pts.size){ const id = g.pin.dataset.jid, k = jm.sel.indexOf(id);   // a tap on a pin: on / off the route
      if(k >= 0) jm.sel.splice(k, 1); else jm.sel.push(id); jmDraw(); jmFoot(); }
    if(!pts.size) g = null; else if(g && g.kind === "pinch"){ const p = [...pts.values()][0]; g = {kind: "pan", x: p[0], y: p[1], v: {...jm.v}, moved: 99}; } };
  $("jmMap").addEventListener("pointerup", up); $("jmMap").addEventListener("pointercancel", up);
  $("jmMap").addEventListener("wheel", ev => { ev.preventDefault(); const b = M().getBoundingClientRect(); zoomAt(jm.v.z - ev.deltaY/240, ev.clientX - b.left, ev.clientY - b.top); }, {passive: false});
  $("jmMap").addEventListener("dblclick", ev => { const b = M().getBoundingClientRect(); zoomAt(jm.v.z + 1, ev.clientX - b.left, ev.clientY - b.top); });
  $("jmIn").addEventListener("click", () => zoomAt(jm.v.z + 1, M().clientWidth/2, M().clientHeight/2));
  $("jmOut").addEventListener("click", () => zoomAt(jm.v.z - 1, M().clientWidth/2, M().clientHeight/2));
  $("jmAll").addEventListener("click", () => { jmFit(); jmDraw(); }); }
$("jmShow").addEventListener("change", ev => { jm.show = ev.target.value; jm.moved = false; try { localStorage.setItem(KEY + "-jmshow", jm.show); } catch(e){} jmFit(); jmDraw(); });
$("jmBase").addEventListener("click", () => { jm.base = jm.base === "street" ? "aerial" : "street"; try { localStorage.setItem(KEY + "-jmbase", jm.base); } catch(e){} jmBar(); jmDraw(); });
$("jmFoot").addEventListener("click", async ev => { const b = ev.target.closest("button"); if(!b) return;
  if(b.dataset.jrm){ jm.sel = jm.sel.filter(id => id !== b.dataset.jrm); jmDraw(); jmFoot(); }
  if(b.dataset.jclear){ jm.sel = []; jmDraw(); jmFoot(); }
  if(b.dataset.jroute != null) window.open(jmRouteURL(+b.dataset.jroute), "_blank"); });
$("jmX").addEventListener("click", () => { $("jmDlg").hidden = true; jmStopLocate(); });
new MutationObserver(() => { if($("jmDlg").hidden) jmStopLocate(); }).observe($("jmDlg"), {attributes: true, attributeFilter: ["hidden"]});
addEventListener("resize", () => { if(!$("jmDlg").hidden) jmSoon(); });
$("jsMap").addEventListener("click", openJobMap); $("jobsMap").addEventListener("click", openJobMap);
