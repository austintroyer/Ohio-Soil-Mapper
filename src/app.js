
/* ============================ shared UI bits (from the parcel grabber) ============================ */
const COUNTY = "https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_County_Boundaries_Land_Only/FeatureServer/0/query";
const basemap = () => (document.querySelector("input[name=basemap]:checked") || {}).value || "current";
const status = (t, err) => { $("status").textContent = t; $("status").className = err ? "err" : ""; };
const ownerKey = a => (a.County||"") + "|" + (a.LocalParcelID||a.OBJECTID);
const loadOwners = () => ({});
const updateExtInfo = () => {};
let noteTimer = 0;
function note(t, ms = 2600){ $("mapnote").textContent = t; clearTimeout(noteTimer); noteTimer = setTimeout(mapNote, ms); floatsPlace(); }
function mapNote(){ let t = "";
  if(tool === "parcel" && view.z < LMIN.parcels) t = "Zoom in to see parcels";
  $("mapnote").textContent = t; floatsPlace(); }
/* the little messages (notes, Loading… / ⚠ warnings) float on top of everything, at the bottom of the part of the screen you can see,
   lifted above any buttons or bars down there — so nothing ever covers them (user, 2026-12-04, tablet audit) */
const FLOAT_AVOID = ["#evalBar", "#evTip", "#sigDock", ".pvside .row", "#kpad", "#finEd", "#jobDlg:not([hidden]) .dfoot", "#hnDlg:not([hidden]) .dbox", "#mailDlg:not([hidden]) .dbox", ".attr"];
function floatsPlace(){
  const full = ["jobsPage", "profDlg", "ctDlg", "jmDlg", "signDlg", "jrDlg", "mailDlg", "trashDlg", "docDlg"].some(id => { const e = $(id); return e && !e.hidden; }) ||
    (!$("finView").hidden && !$("finView").classList.contains("dock")) || !$("pv").hidden;
  const L = full ? 0 : (typeof mapCoverLeft === "function" ? mapCoverLeft() : 0), R = full ? 0 : (typeof mapCoverRight === "function" ? mapCoverRight() : 0);
  const vis = e => e && e.getClientRects().length && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden";
  const obstacles = FLOAT_AVOID.flatMap(sel => [...document.querySelectorAll(sel)]).filter(vis).map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
  const lift = (x0, x1, base) => { let b = base; for(let k = 0; k < 4; k++) for(const r of obstacles){ if(r.right <= x0 || r.left >= x1) continue; const top = innerHeight - b;
      if(r.bottom > top - 30 && r.top < innerHeight - 4 && r.top < top + 4) b = Math.max(b, innerHeight - r.top + 8); } return b; };
  const bz = $("busy"), nt = $("mapnote"), sb = Math.max(14, parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sab")) || 0);
  let bTop = innerHeight; bz.classList.toggle("ovl", full);   // map loading / map warnings only matter while the map shows
  if(bz.textContent && !full){ const w = bz.offsetWidth, x0 = L + 10; const b = lift(x0, x0 + w, sb); bz.style.setProperty("--fl", x0 + "px"); bz.style.setProperty("--fb", b + "px"); bTop = innerHeight - b - bz.offsetHeight; obstacles.push(bz.getBoundingClientRect()); }
  if(nt.textContent){ const cx = L + (innerWidth - L - R)/2, w = Math.min(nt.offsetWidth, innerWidth - L - R - 16); const b = lift(cx - w/2, cx + w/2, sb);
    nt.style.setProperty("--fl", cx + "px"); nt.style.setProperty("--fb", b + "px"); nt.style.setProperty("--fmw", Math.max(200, innerWidth - L - R - 24) + "px"); } }
addEventListener("resize", () => { floatsPlace(); if(typeof soilHerePlace === "function") soilHerePlace(); });
document.body.append($("busy"), $("mapnote"));   // out of the map's layer, so no panel or page can sit on top of them
const errs = new Set();
function reportErr(t){ errs.add(t); busy(); }
const busy = () => { const e = [...errs].slice(-2).join(" · ");
  $("busy").textContent = (pending > 0 ? "Loading… " : "") + (e ? "⚠ " + e : ""); floatsPlace();
  $("busy").title = [...errs].join("\n"); };
function changed(){ if(typeof thumbSoon === "function") thumbSoon(); errs.clear(); schedule(); clearTimeout(loadTimer); loadVisible(); loadContoursView(); mapNote(); saveView(); }
function changedSoon(){ scheduleView(); clearTimeout(loadTimer); loadTimer = setTimeout(() => { loadVisible(); loadContoursView(); mapNote(); saveView(); }, 220); }
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
$("county").insertAdjacentHTML("beforeend", COUNTIES.map(c => `<option>${c}</option>`).join(""));

/* ============================ soil mapper: data ============================ */
const KEY = "osm1", SUBJECT = "#ff2bd6", SEL = "#12b5e0";
let EXP = null;                 // set while rendering an export
let items = [], selId = null, selVtx = -1, tool = "select", draft = null, hover = null, snapOn = true, nextId = 1, snapPt = null, orthoG = null, lastHover = null;
const META_FIELDS = [["title","Map title"],["client","Client / applicant"],["address","Property address / location"],["parcel","Parcel #"],
  ["county","County"],["township","Township"],["evaluator","Soil evaluator / company"],["drawnBy","Drawn by"],["date","Date"],["notes","Note on the map"]];
const meta = {title: "Soil Evaluation Map"};
const PRESETS = ["#ff69b4","#ff3b30","#ff9500","#ffd400","#34c759","#00c7be","#0a84ff","#bf5af2","#ffffff","#8e8e93","#1c1c1e","#a0522d"];
const DEF = {
  pin:  {color:"#ff69b4", size:8, shape:"pin"},
  well: {color:"#1e40ff", size:8, width:1.6, dash:"dash", radius:50},
  line: {color:"#ff3b30", width:2.5, dash:"solid"},
  poly: {color:"#ff3b30", width:2.5, dash:"solid", fill:"none", alpha:0.2},
  dim:  {color:"#ffffff", width:1.6},
  text: {color:"#ffffff", size:15, halo:true, bold:true}};
const styleMem = (() => { try { return JSON.parse(localStorage.getItem(KEY + "-style2") || "{}"); } catch(e){ return {}; } })();
if(styleMem.pin && styleMem.pin.color === "#ff2d55") delete styleMem.pin.color;   // old default red → new pink default
/* Test Hole Style (Settings → Preferences, user 2026-12-04): how new test holes look and what they're called — TH / TP / TB or your own */
const HOLE_STYLE_KEY = KEY + "-holestyle", HOLE_PREFIXES = ["TH", "TP", "TB"];
function holeStyle(){ let o = {}; try { o = JSON.parse(localStorage.getItem(HOLE_STYLE_KEY) || "{}") || {}; } catch(e){}
  const prefix = typeof o.prefix === "string" ? o.prefix.trim().slice(0, 8) : "TH";
  return {prefix, shape: SHAPE_IDS.includes(o.shape) ? o.shape : DEF.pin.shape, color: /^#[0-9a-f]{6}$/i.test(o.color || "") ? o.color : DEF.pin.color, size: Math.max(4, Math.min(16, +o.size || DEF.pin.size))}; }
const holePrefix = () => holeStyle().prefix;
const SHAPE_IDS = ["pin", "ccross", "square", "circle", "cross"];
const styleFor = type => { const t = type === "rect" ? "poly" : type, s = {...DEF[t], ...(styleMem[t] || {})};
  if(t === "pin"){ const hs = holeStyle(); s.shape = hs.shape; s.color = hs.color; s.size = hs.size; }   // new test holes start in your Test Hole Style; "Other point" switches to blue
  return s; };
function rememberStyle(it){ const t = it.type === "rect" ? "poly" : it.type; styleMem[t] = {...it.style}; try { localStorage.setItem(KEY + "-style2", JSON.stringify(styleMem)); } catch(e){} }
const TYPE_NAME = {pin:"Pin", well:"Well", line:"Line", poly:"Area", rect:"Rectangle", dim:"Dimension", text:"Label"};
/* the legend says what the test holes are, from their name (user, 2026-12-04): TP → test pits, TB → borings */
const holeLegend = it => { const p = (/^\s*([A-Za-z.]+)/.exec(it.label || "") || [])[1]; const u = (p || "").replace(/\./g, "").toUpperCase(); return u === "TP" ? "Test pit locations" : u === "TB" ? "Test boring locations" : "Test hole locations"; };
const LEGEND_DEF = it => it.type === "well" ? "Well" : it.type === "pin" ? (it.kind === "other" ? "Other point" : holeLegend(it)) : it.type === "poly" || it.type === "rect" ? "Soil area" : it.type === "line" ? (isFilledLine(it) ? "Soil area" : "Line") : "";

/* geometry in feet (web mercator → ground) */
const latOfY = y => toLL(0, y)[1];
const kft = y => Math.cos(latOfY(y)*Math.PI/180)/US_FT;              // ground feet per mercator meter
const distFt = (a, b) => Math.hypot(b[0]-a[0], b[1]-a[1])*kft((a[1]+b[1])/2);
const lenFt = (pts, closed) => { let s = 0; for(let i = 0; i < pts.length - 1; i++) s += distFt(pts[i], pts[i+1]); if(closed && pts.length > 2) s += distFt(pts[pts.length-1], pts[0]); return s; };
const areaFt = pts => { if(pts.length < 3) return 0; const k = kft(pts.reduce((s, p) => s + p[1], 0)/pts.length); return Math.abs(ringArea([...pts, pts[0]]))*k*k; };
const fmtFt = v => v < 100 ? v.toFixed(1) + " ft" : Math.round(v).toLocaleString() + " ft";
const fmtFtDim = v => v < 100 ? v.toFixed(1) + "'" : Math.round(v).toLocaleString() + "'";
const fmtArea = sf => (sf/43560 >= 0.1 ? (sf/43560).toFixed(2) + " ac" : (sf/43560).toFixed(3) + " ac") + ` (${Math.round(sf).toLocaleString()} sq ft)`;
const closedType = t => t === "poly" || t === "rect";
const llOf = p => { const [lon, lat] = toLL(p[0], p[1]); return [lat, lon]; };

/* ============================ undo, autosave ============================ */
const undo = [], redo = [];
const snap = () => JSON.stringify({items, selected: [...selected.values()].map(f => ({id: f.id, a: f.a, rings: f.rings}))});
function restore(s){ const o = JSON.parse(s); items = o.items; selected.clear(); for(const f of o.selected) selected.set(f.id, {...f, bb: bbox(f.rings), c: centroid(bigRing(f.rings))});
  if(!items.find(i => i.id === selId)){ selId = null; selVtx = -1; } }
function commit(before){ undo.push(before); if(undo.length > 120) undo.shift(); redo.length = 0; touched(); }
function doUndo(){ if(draft && draft.pts.length){ draftBack(); return; } if(!undo.length) return; redo.push(snap()); restore(undo.pop()); touched(); }
function doRedo(){ if(!redo.length) return; undo.push(snap()); restore(redo.pop()); touched(); }
let saveTimer = 0;
function touched(){ renderPanel(); schedule(); if(ppOn) renderPP(); clearTimeout(saveTimer); saveTimer = setTimeout(saveLocal, 400); if(typeof autoOfflineSoon === "function") autoOfflineSoon();   // the parcel's aerial kept for offline (offline.js)
  $("undoBtn").disabled = !undo.length && !draft; $("redoBtn").disabled = !redo.length; }
function projectJSON(){
  const ll = p => { const [lon, lat] = toLL(p[0], p[1]); return [+lon.toFixed(8), +lat.toFixed(8)]; };
  return {app: "ohio-soil-mapper", version: 1, saved: new Date().toISOString(), meta: {...meta},
    view: {center: ll([view.cx, view.cy]), zoom: +view.z.toFixed(2)},
    subject: [...selected.values()].map(f => ({id: f.id, a: f.a, rings: f.rings.map(r => r.map(ll))})),
    items: items.map(it => ({...it, pts: it.pts.map(ll), leader: it.leader ? ll(it.leader) : null}))};
}
function loadProject(o){
  if(!o || o.app !== "ohio-soil-mapper") throw new Error("That file isn't a Soil Mapper map.");
  const m = p => toMerc(p[0], p[1]);
  items = (o.items || []).map(it => ({...it, pts: it.pts.map(m), leader: it.leader ? m(it.leader) : null}));
  nextId = [...items, ...((o.meta && o.meta.trash) || []).map(x => x.it || {})].reduce((n, it) => Math.max(n, (+it.id || 0) + 1), 1);   // a number in the Trash is never handed out again
  selected.clear(); for(const f of o.subject || []){ const rings = f.rings.map(r => r.map(m)); selected.set(f.id, {id: f.id, a: f.a, rings, bb: bbox(rings), c: centroid(bigRing(rings))}); }
  for(const k of Object.keys(meta)) delete meta[k]; Object.assign(meta, {title: "Soil Evaluation Map"}, o.meta || {});
  selId = null; selVtx = -1; undo.length = redo.length = 0;
  if(o.view && o.view.center){ const c = m(o.view.center); view = {cx: c[0], cy: c[1], z: o.view.zoom || 18}; changed(); }
  touched();
}
function saveLocal(){ try { localStorage.setItem(KEY + "-project", JSON.stringify(projectJSON())); $("saved").textContent = items.length ? "Saved on this device" : ""; } catch(e){ $("saved").textContent = "Couldn't autosave"; }
  if(typeof jobsSaveCurrent === "function") jobsSaveCurrent(); }
let viewTimer = 0;
function saveView(){ clearTimeout(viewTimer); viewTimer = setTimeout(() => { try { localStorage.setItem(KEY + "-view", JSON.stringify({cx: view.cx, cy: view.cy, z: view.z})); } catch(e){} }, 500); }
function startView(){
  let ok = false;
  try { const p = JSON.parse(localStorage.getItem(KEY + "-project") || "null"); if(p && p.items){ loadProject(p); ok = !!p.view; try { if(tidyMeta(meta)) setTimeout(touched, 0); } catch(e){} } } catch(e){}   // normal capitals, phone punctuated (jobs.js)
  try { const v = JSON.parse(localStorage.getItem(KEY + "-view") || "null"); if(v && isFinite(v.cx)){ view = v; ok = true; } } catch(e){}
  if(!ok) fit(OHIO, 9, 20); else changed();
}

/* ============================ drawing the items ============================ */
const S = (p, e, r) => [(p[0]-e[0])/r, (e[3]-p[1])/r];
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`; };
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299*(n>>16&255) + 0.587*(n>>8&255) + 0.114*(n&255))/255; };
const haloFor = c => lum(c) > 0.55 ? "rgba(0,0,0,.85)" : "rgba(255,255,255,.92)";
/* little pictures for the line-type and fill choices */
const ico = (name, body) => `<svg class="oi" viewBox="0 0 44 16" width="44" height="16" role="img" aria-label="${name}"><title>${name}</title>${body}</svg>`;
const LINE_ICONS = {
  solid: ico("Solid", '<line x1="3" y1="8" x2="41" y2="8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'),
  dash:  ico("Dashed", '<line x1="3" y1="8" x2="41" y2="8" stroke="currentColor" stroke-width="2.6" stroke-dasharray="7 5"/>'),
  dot:   ico("Dotted", '<line x1="4" y1="8" x2="41" y2="8" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="0.1 6"/>'),
  flow:  ico("Directional", '<line x1="2" y1="8" x2="37" y2="8" stroke="currentColor" stroke-width="1.8"/><path d="M10 4.5L14 8L10 11.5M22 4.5L26 8L22 11.5M33 4.5L37 8L33 11.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>')};
const FILL_ICONS = {
  none:  ico("No fill", '<rect x="12" y="2" width="20" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/>'),
  tint:  ico("Tint", '<rect x="12" y="2" width="20" height="12" rx="1.5" fill="currentColor" fill-opacity=".38" stroke="currentColor" stroke-width="1.8"/>'),
  hatch: ico("Hatch", '<defs><clipPath id="hc"><rect x="12" y="2" width="20" height="12" rx="1.5"/></clipPath></defs><g clip-path="url(#hc)" stroke="currentColor" stroke-width="1.3">' +
    [0,5,10,15,20,25,30].map(d => `<line x1="${8+d}" y1="16" x2="${20+d}" y2="0"/>`).join("") + '</g><rect x="12" y="2" width="20" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/>')};
const LINE_OPTS = [["solid", LINE_ICONS.solid], ["dash", LINE_ICONS.dash], ["dot", LINE_ICONS.dot], ["flow", LINE_ICONS.flow]];
const FILL_OPTS = [["none", FILL_ICONS.none], ["tint", FILL_ICONS.tint], ["hatch", FILL_ICONS.hatch]];
/* ONE slider look for the whole app: slider + number box (+ % for fill) */
function sliderHTML(attr, min, max, step, val, name){ const isPct = /alpha/.test(attr), shown = isPct ? Math.round(val*100) : val;
  return `<div class="rv"><input type="range" ${attr} min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${name}">` +
    `<input type="number" class="num" data-for="${name}" min="${isPct ? Math.round(min*100) : min}" max="${isPct ? Math.round(max*100) : max}" step="${isPct ? 5 : step}" value="${shown}" aria-label="${name} value"${isPct ? ' data-pct="1"' : ""}>${isPct ? '<span class="u">%</span>' : ""}</div>`; }
function wireSliders(box){
  box.querySelectorAll(".rv").forEach(rv => { const r = rv.querySelector("input[type=range]"), n = rv.querySelector("input.num"), p = !!n.dataset.pct;
    const show = () => { const v = parseFloat(r.value); n.value = p ? Math.round(v*100) : (r.step < 1 ? +v.toFixed(1) : v); };
    r.addEventListener("input", show);
    n.addEventListener("change", () => { let v = parseFloat(n.value); if(!isFinite(v)){ show(); return; } if(p) v /= 100;
      v = Math.max(+r.min, Math.min(+r.max, v)); r.value = v; r.dispatchEvent(new Event("input")); r.dispatchEvent(new Event("change")); show(); });
    n.addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); n.blur(); } }); });
}
/* ONE set of names for the same settings everywhere (side panel, styles library, …) */
const LBL = {circleRadius: "Circle radius", lineType: "Line type", lineSize: "Line size", fillType: "Fill type", fillPct: "Fill %", symbolSize: "Symbol size", textSize: "Text size"};
const DASH = {solid: [], dash: [9, 6], dot: [2, 5], flow: []};
/* "Directional" line type: identical open arrows spaced evenly along the line in the direction it was drawn,
   the last one sitting exactly on the end of the line (spacing is stretched slightly so it always comes out even) */
function flowMarks(sp, closed, st){
  const lw = st.width || 2, pts = closed ? [...sp, sp[0]] : sp, want = 42 + lw*5, ch = 4.5 + lw*1.7;
  const segs = []; let total = 0;
  for(let i = 0; i < pts.length - 1; i++){ const l = Math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]); if(l > 0.01){ segs.push({a: pts[i], b: pts[i+1], l, s: total}); total += l; } }
  if(!segs.length || total < ch*2) return;
  const at = d => { const k = segs.find(q => d <= q.s + q.l + 1e-6) || segs[segs.length-1]; const t = Math.min(1, (d - k.s)/k.l), ux = (k.b[0]-k.a[0])/k.l, uy = (k.b[1]-k.a[1])/k.l;
    return [k.a[0] + (k.b[0]-k.a[0])*t, k.a[1] + (k.b[1]-k.a[1])*t, ux, uy]; };
  const count = Math.max(1, Math.round(total/want)), step = total/count;
  ctx.save(); ctx.setLineDash([]); ctx.lineJoin = "miter"; ctx.lineCap = "butt"; ctx.beginPath();
  for(let j = 1; j <= count; j++){ const [x, y, ux, uy] = at(j*step), nx = -uy, ny = ux;   // tip of each arrow sits on the mark
    ctx.moveTo(x - ux*ch + nx*ch*0.75, y - uy*ch + ny*ch*0.75); ctx.lineTo(x, y); ctx.lineTo(x - ux*ch - nx*ch*0.75, y - uy*ch - ny*ch*0.75); }
  ctx.lineWidth = lw + 2.2; ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.stroke(); ctx.lineWidth = lw; ctx.strokeStyle = st.color; ctx.stroke();
  ctx.restore();
}
const hatchCache = new Map();
function hatch(color){ const k = color + DPR; if(hatchCache.has(k)) return hatchCache.get(k);
  const c = document.createElement("canvas"), n = Math.round(10*DPR); c.width = c.height = n; const g = c.getContext("2d");
  g.strokeStyle = color; g.lineWidth = 1.4*DPR; g.beginPath(); g.moveTo(-1, n+1); g.lineTo(n+1, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(n-1, n+1); g.lineTo(n+1, n-1); g.stroke();
  const p = ctx.createPattern(c, "repeat"); if(p.setTransform) p.setTransform(new DOMMatrix().scale(1/DPR)); hatchCache.set(k, p); return p; }
function txt(s, x, y, o){
  const size = o.size || 13; ctx.font = `${o.bold === false ? 600 : 800} ${size}px Figtree, system-ui, sans-serif`;
  ctx.save(); ctx.translate(x, y); if(o.angle) ctx.rotate(o.angle);
  ctx.textAlign = o.align || "center"; ctx.textBaseline = o.base || "middle"; ctx.lineJoin = "round";
  const lines = String(s).split("\n"), lh = size*1.18;
  lines.forEach((l, i) => { const ly = (i - (lines.length-1)/2)*lh;
    if(o.halo !== false){ ctx.lineWidth = Math.max(3, size*0.26); ctx.strokeStyle = o.haloColor || haloFor(o.color); ctx.strokeText(l, 0, ly); }
    ctx.fillStyle = o.color; ctx.fillText(l, 0, ly); });
  ctx.restore();
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)); return {w, h: lh*lines.length};
}
function arrow(ax, ay, bx, by, size, color){   // arrowhead at b pointing from a, with a thin dark outline
  const an = Math.atan2(by-ay, bx-ax); ctx.save(); ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(bx, by);
  ctx.lineTo(bx - size*Math.cos(an - 0.4), by - size*Math.sin(an - 0.4)); ctx.lineTo(bx - size*0.8*Math.cos(an), by - size*0.8*Math.sin(an));
  ctx.lineTo(bx - size*Math.cos(an + 0.4), by - size*Math.sin(an + 0.4)); ctx.closePath();
  ctx.lineJoin = "miter"; ctx.miterLimit = 6; ctx.lineWidth = 2; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.stroke();
  ctx.fillStyle = color; ctx.fill(); ctx.restore(); }
const ICON_ZOOM = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.3" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M15.3 15.3L20.5 20.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
const ICON_REPORT = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M6 3h8.5L19 7.5V21H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12h7M9 15h7M9 18h4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;   // a soil report (the test hole's log)
const ICON_TRASH = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M3.5 6.5h17M9 6.5V4h6v2.5M5.8 6.5l1.1 14h10.2l1.1-14M10 10.5v6.5M14 10.5v6.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const SHAPE_OPTS = [
  ["pin", `<svg class="shp" viewBox="0 0 20 20" aria-label="Pin"><path fill-rule="evenodd" fill="currentColor" d="M10 19C9.3 17.4 4.4 13 4.4 8.6a5.6 5.6 0 0 1 11.2 0C15.6 13 10.7 17.4 10 19zM10 6.4a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0-4.4z"/></svg>`],
  ["ccross", `<svg class="shp" viewBox="0 0 20 20" aria-label="Circle with cross"><circle cx="10" cy="10" r="6.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 2v16M2 10h16" stroke="currentColor" stroke-width="2"/></svg>`],
  ["square", `<svg class="shp" viewBox="0 0 20 20" aria-label="Square"><rect x="4.5" y="4.5" width="11" height="11" fill="currentColor"/></svg>`],
  ["circle", `<svg class="shp" viewBox="0 0 20 20" aria-label="Circle"><circle cx="10" cy="10" r="6" fill="currentColor"/></svg>`],
  ["cross", `<svg class="shp" viewBox="0 0 20 20" aria-label="Cross"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`]];
function pinShape(x, y, st, selectedPin){
  const s = st.size || 8; ctx.setLineDash([]); ctx.beginPath();
  if(st.shape === "square") ctx.rect(x - s, y - s, 2*s, 2*s);
  else if(st.shape === "triangle"){ ctx.moveTo(x, y - s*1.25); ctx.lineTo(x + s*1.15, y + s*0.8); ctx.lineTo(x - s*1.15, y + s*0.8); ctx.closePath(); }
  else if(st.shape === "ccross"){ const R = s*1.15;
    for(const [w, c] of [[selectedPin ? 5.2 : 4.2, selectedPin ? SEL : "rgba(0,0,0,.55)"], [2.2, st.color]]){ ctx.beginPath(); ctx.arc(x, y, R*0.8, 0, Math.PI*2);
      ctx.moveTo(x, y - R*1.25); ctx.lineTo(x, y + R*1.25); ctx.moveTo(x - R*1.25, y); ctx.lineTo(x + R*1.25, y); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.lineCap = "butt"; ctx.stroke(); }
    return; }
  else if(st.shape === "cross"){ ctx.lineWidth = 3.2; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = st.color; ctx.stroke(); return; }
  else if(st.shape === "pin"){ ctx.moveTo(x, y); ctx.bezierCurveTo(x - s*0.3, y - s*0.9, x - s*1.3, y - s*1.4, x - s*1.3, y - s*2.3); ctx.arc(x, y - s*2.3, s*1.3, Math.PI, 0); ctx.bezierCurveTo(x + s*1.3, y - s*1.4, x + s*0.3, y - s*0.9, x, y); }
  else ctx.arc(x, y, s, 0, Math.PI*2);
  ctx.fillStyle = st.color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = selectedPin ? SEL : lum(st.color) > 0.8 ? "#222" : "#fff"; ctx.stroke();
  if(st.shape === "pin"){ ctx.beginPath(); ctx.arc(x, y - s*2.3, s*0.45, 0, Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill(); }
}
const readableA = a => { while(a > Math.PI/2) a -= Math.PI; while(a < -Math.PI/2) a += Math.PI; return a; };
function segLabels(sp, closed, color){
  const n = closed ? sp.length : sp.length - 1;
  for(let i = 0; i < n; i++){ const a = sp[i], b = sp[(i+1) % sp.length], l = Math.hypot(b[0]-a[0], b[1]-a[1]); if(l < 34) continue;
    const an = readableA(Math.atan2(b[1]-a[1], b[0]-a[0])), nx = -Math.sin(an)*9, ny = Math.cos(an)*9;
    txt(fmtFtDim(distFt(sp.m[i], sp.m[(i+1) % sp.length])), (a[0]+b[0])/2 - nx, (a[1]+b[1])/2 - ny, {size: 11.5, color, angle: an}); }
}
function editLens(sp, closed){   // while a line/area is selected: every side's length to the nearest foot, at a fixed readable screen size
  const n = closed ? sp.length : sp.length - 1, k = 1/SZ, c = sp.reduce((s, p) => [s[0] + p[0]/sp.length, s[1] + p[1]/sp.length], [0, 0]);
  for(let i = 0; i < n; i++){ const a = sp[i], b = sp[(i+1) % sp.length], l = Math.hypot(b[0]-a[0], b[1]-a[1]); if(l*SZ < 30) continue;
    const an = readableA(Math.atan2(b[1]-a[1], b[0]-a[0])), off = 12*k, mx = (a[0]+b[0])/2, my = (a[1]+b[1])/2;
    let nx = Math.sin(an)*off, ny = -Math.cos(an)*off;   // above the line by default
    if(closed && (mx - c[0])*nx + (my - c[1])*ny < 0){ nx = -nx; ny = -ny; }   // areas: always on the outside
    txt(Math.round(distFt(sp.m[i], sp.m[(i+1) % sp.length])).toLocaleString() + "'", mx + nx, my + ny,
      {size: 13*k, color: "#fff", angle: an, haloColor: "rgba(0,0,0,.85)"}); }
}
/* items are drawn at their printed size: on screen everything is scaled by SZ so a pin, line or label
   looks the same size relative to the ground as it will on the PDF at the Create map scale */
let SZ = 1;
const Sz = (p, e, r) => { const q = S(p, e, r); return [q[0]/SZ, q[1]/SZ]; };
/* same on-screen size as the Create map preview: the preview shows the page scaled to fit the window
   (P screen px per printed inch); items are drawn in printed units of 1/96 inch, so the factor is P/96 */
function annoScale(){
  const L = pageLayout(PV.page), w = wide();
  const bw = w ? innerWidth - 380 : innerWidth, bh = w ? innerHeight : innerHeight*0.54;
  const pad = w ? 28 : 10, top = w ? pad : 54, bot = w ? pad : 30;
  const P = Math.min((bw - 2*pad - (w ? 70 : 0))/L.pw, (bh - top - bot)/L.ph);
  return Math.max(0.6, Math.min(3, P/96));
}
function drawItem(it, e, r, isSel){
  ctx.save(); ctx.scale(SZ, SZ);
  try { drawItem0(it, e, r, isSel); } finally { ctx.restore(); }
  if(it._bb && (it.type === "pin" || it.type === "well" || it.type === "text")) it._bb = it._bb.map(v => v*SZ);
}
function drawItem0(it, e, r, isSel){
  const st = it.style, sp = it.pts.map(p => Sz(p, e, r)); sp.m = it.pts;
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if(it.type === "pin"){
    const [x, y] = sp[0]; pinShape(x, y, st, isSel);
    if(it.label){ const L = it._lab || {x: x + (st.size || 8) + 4, y: y - (st.shape === "pin" ? (st.size || 8)*2.3 : 0), align: "left"};
      txt(it.label, L.x, L.y, {size: it.labelSize || 13, color: "#fff", align: L.align, haloColor: "rgba(0,0,0,.85)"}); }
    it._bb = [x - 14, y - 14 - (st.shape === "pin" ? (st.size||8)*2.6 : 0), x + 14, y + 14];
  } else if(it.type === "line" || closedType(it.type)){
    const closed = closedType(it.type);
    if(!closed && st.fill && st.fill !== "none"){ const cr = closingRing(it);
      if(cr){ ctx.beginPath(); cr.ring.forEach((p, i) => { const q = Sz(p, e, r); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath();
        ctx.fillStyle = st.fill === "hatch" ? hatch(hexA(st.color, Math.min(1, (st.alpha || .2)*3))) : hexA(st.color, st.alpha ?? .2); ctx.fill(); } }
    ctx.beginPath(); sp.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); if(closed) ctx.closePath();
    if(closed && st.fill && st.fill !== "none"){ ctx.fillStyle = st.fill === "hatch" ? hatch(hexA(st.color, Math.min(1, (st.alpha || .2)*3))) : hexA(st.color, st.alpha ?? .2); ctx.fill(); }
    const broken = st.dash === "dash" || st.dash === "dot";   // dashed / dotted lines get no dark shadow underneath (selection glow still shows)
    if(isSel || !broken){ ctx.setLineDash([]); ctx.lineWidth = (st.width || 2) + 2.2; ctx.strokeStyle = isSel ? hexA(SEL, .9) : "rgba(0,0,0,.35)"; ctx.stroke(); }
    ctx.setLineDash((DASH[st.dash] || []).map(v => v*Math.max(1, (st.width||2)/2.5))); ctx.lineWidth = st.width || 2; ctx.strokeStyle = st.color; ctx.stroke(); ctx.setLineDash([]);
    if(st.dash === "flow") flowMarks(sp, closed, st);
    if(isSel && !EXP && sp.length > 1) editLens(sp, closed);
    let lab = it.label || "";
    if(!closed && it.showTotal) lab = (lab ? lab + "\n" : "") + fmtFt(lenFt(it.pts));
    if(lab){
      if(closed){ const c = centroid([...sp, sp[0]]); txt(lab, c[0] + (it.lo ? it.lo[0] : 0), c[1] + (it.lo ? it.lo[1] : 0), {size: it.labelSize || 15, color: st.color}); }
      else { let bi = 0, bl = -1; for(let i = 0; i < sp.length - 1; i++){ const l = Math.hypot(sp[i+1][0]-sp[i][0], sp[i+1][1]-sp[i][1]); if(l > bl){ bl = l; bi = i; } }
        const a = sp[bi], b = sp[bi+1], an = readableA(Math.atan2(b[1]-a[1], b[0]-a[0]));
        txt(lab, (a[0]+b[0])/2 + Math.sin(an)*13, (a[1]+b[1])/2 - Math.cos(an)*13, {size: it.labelSize || 13, color: st.color, angle: an}); }
    }
  } else if(it.type === "well"){   // X, label, and a circle of the chosen radius measured on the ground
    const [x, y] = sp[0], s = st.size || 8, rad = (st.radius || 50)/kft(it.pts[0][1])/r/SZ, lw = st.width || 1.6;
    if(st.circle !== false && rad > 2){ ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI*2);
      if(isSel || !(st.dash === "dash" || st.dash === "dot")){ ctx.setLineDash([]); ctx.lineWidth = lw + 2; ctx.strokeStyle = isSel ? hexA(SEL, .8) : "rgba(0,0,0,.28)"; ctx.stroke(); }
      ctx.setLineDash((DASH[st.dash] || []).map(v => v*Math.max(1, lw/2.5))); ctx.lineWidth = lw; ctx.strokeStyle = st.color; ctx.stroke(); ctx.setLineDash([]); }
    const k = s*0.75; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k); ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k);
    ctx.lineWidth = s*0.42 + 2.4; ctx.strokeStyle = isSel ? SEL : "rgba(0,0,0,.55)"; ctx.stroke(); ctx.lineWidth = s*0.42; ctx.strokeStyle = st.color; ctx.stroke();
    const m = it.label ? txt(it.label, x + k + 5, y, {size: it.labelSize || 13, color: st.color, align: "left"}) : {w: 0, h: 0};
    it._bb = [x - k - 4, y - Math.max(k, m.h/2) - 4, x + k + 5 + m.w + 4, y + Math.max(k, m.h/2) + 4];
  } else if(it.type === "dim"){
    const [a, b] = sp, L = Math.hypot(b[0]-a[0], b[1]-a[1]); if(L < 1) return;
    const ux = (b[0]-a[0])/L, uy = (b[1]-a[1])/L, nx = -uy, ny = ux, col = st.color;
    // arrowheads and the label gap grow with the line size (no end ticks)
    const lw = st.width || 1.6, ah = 7 + lw*2.6, arrows = L > ah*2.6, inset = arrows ? ah*0.7 : 2;
    ctx.setLineDash([]); ctx.lineCap = "butt";
    for(const [w, c] of [[lw + 2.4, "rgba(0,0,0,.55)"], [lw, col]]){
      ctx.beginPath(); ctx.moveTo(a[0] + ux*inset, a[1] + uy*inset); ctx.lineTo(b[0] - ux*inset, b[1] - uy*inset);
      ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
    if(arrows){ arrow(a[0] + ux*ah*1.2, a[1] + uy*ah*1.2, a[0], a[1], ah, col); arrow(b[0] - ux*ah*1.2, b[1] - uy*ah*1.2, b[0], b[1], ah, col); }
    const an = readableA(Math.atan2(uy, ux)), s = it.label || fmtFtDim(distFt(it.pts[0], it.pts[1])), ts = it.labelSize || 13;
    const gap = lw/2 + 1.2 + Math.max(2, ts*0.26)/2 + ts*0.55 + 2;   // half the line + its outline + the text halo + half the text height
    txt(s, (a[0]+b[0])/2 + Math.sin(an)*gap, (a[1]+b[1])/2 - Math.cos(an)*gap, {size: ts, color: col, angle: an});
  } else if(it.type === "text"){
    const [x, y] = sp[0];
    if(it.leader){ const [lx, ly] = Sz(it.leader, e, r);
      ctx.save(); ctx.font = `800 ${st.size}px Figtree, system-ui, sans-serif`; const lines = String(it.label||"").split("\n");
      const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 8, h = st.size*1.18*lines.length + 6; ctx.restore();
      const dx = lx - x, dy = ly - y, t = Math.min(Math.abs(dx) > 1e-6 ? (w/2)/Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? (h/2)/Math.abs(dy) : 1e9, 1);
      const sx = x + dx*t, sy = y + dy*t, L = Math.hypot(lx - sx, ly - sy), ah = 12;
      if(L > ah + 2){ const ex = lx - (lx - sx)/L*ah*0.8, ey = ly - (ly - sy)/L*ah*0.8;
        ctx.lineCap = "butt";
        for(const [wd, c] of [[4, "rgba(0,0,0,.5)"], [1.8, st.color]]){ ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.lineWidth = wd; ctx.strokeStyle = c; ctx.setLineDash([]); ctx.stroke(); }
        ctx.lineCap = "round"; }
      arrow(sx, sy, lx, ly, ah, st.color); }
    const m = txt(it.label || " ", x, y, {size: st.size, color: st.color, halo: st.halo !== false, bold: st.bold !== false});
    it._bb = [x - m.w/2 - 4, y - m.h/2 - 3, x + m.w/2 + 4, y + m.h/2 + 3];
    if(isSel){ ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.strokeStyle = SEL; ctx.strokeRect(it._bb[0], it._bb[1], it._bb[2]-it._bb[0], it._bb[3]-it._bb[1]); ctx.setLineDash([]); }
  }
}
/* an open polyline whose two ends sit on another shape's edge can be filled: close it along that edge */
const ON_EDGE = 1.5;   // web-mercator meters (about 3–4 ft in Ohio)
function projPath(p, pts, closed){ let best = null; const n = closed ? pts.length : pts.length - 1;
  for(let i = 0; i < n; i++){ const a = pts[i], b = pts[(i+1) % pts.length], dx = b[0]-a[0], dy = b[1]-a[1], L = dx*dx + dy*dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy)/L)) : 0, q = [a[0] + t*dx, a[1] + t*dy], d = Math.hypot(q[0]-p[0], q[1]-p[1]);
    if(!best || d < best.d) best = {i, t, d, q}; }
  return best; }
function arcAlong(pts, closed, from, to, forward){   // path along a shape's edge from one projected point to another
  const out = [from.q], n = pts.length;
  if(!closed){ if(from.i + from.t <= to.i + to.t){ for(let k = from.i + 1; k <= to.i; k++) out.push(pts[k]); } else { for(let k = from.i; k > to.i; k--) out.push(pts[k]); } out.push(to.q); return out; }
  if(forward){ if(from.i === to.i && to.t >= from.t){ out.push(to.q); return out; }
    for(let k = (from.i + 1) % n, g = 0; g <= n; g++, k = (k + 1) % n){ out.push(pts[k]); if(k === to.i) break; } }
  else { if(from.i === to.i && to.t <= from.t){ out.push(to.q); return out; }
    for(let k = from.i, g = 0; g <= n; g++, k = (k - 1 + n) % n){ out.push(pts[k]); if(k === (to.i + 1) % n) break; } }
  out.push(to.q); return out; }
function closingRing(it){
  if(it.type !== "line" || it.pts.length < 2) return null;
  const a = it.pts[0], b = it.pts[it.pts.length - 1];
  const cands = items.filter(o => o !== it && (o.type === "line" || closedType(o.type)));
  if(it.fillWith){ const i = cands.findIndex(o => o.id === it.fillWith); if(i > 0) cands.unshift(cands.splice(i, 1)[0]); }
  for(const o of cands){
    const closed = closedType(o.type), pa = projPath(a, o.pts, closed), pb = projPath(b, o.pts, closed);
    if(!pa || !pb || pa.d > ON_EDGE || pb.d > ON_EDGE || Math.hypot(pa.q[0]-pb.q[0], pa.q[1]-pb.q[1]) < 0.3) continue;
    const arcs = closed ? [arcAlong(o.pts, true, pb, pa, true), arcAlong(o.pts, true, pb, pa, false)] : [arcAlong(o.pts, false, pb, pa)];
    let best = null;
    for(const arc of arcs){ const ring = [...it.pts, ...arc.slice(1, -1)], A = Math.abs(ringArea([...ring, ring[0]])); if(!best || A < best.A) best = {ring, A, partner: o}; }
    return best; }
  return null; }
/* polylines that end on a shape's edge stay attached when that shape (or its corner) is moved */
function gluedEnds(o){ const out = []; if(!(o.type === "line" || closedType(o.type))) return out; const closed = closedType(o.type);
  for(const L of items){ if(L === o || L.type !== "line") continue;
    for(const end of [0, L.pts.length - 1]){ const pr = projPath(L.pts[end], o.pts, closed); if(pr && pr.d <= ON_EDGE) out.push({L, end, i: pr.i, t: pr.t}); } }
  return out; }
function applyGlue(o, glue){ const n = o.pts.length;
  for(const g of glue){ const p = o.pts[g.i], q = o.pts[(g.i + 1) % n]; if(!p || !q) continue; g.L.pts[g.end] = [p[0] + g.t*(q[0]-p[0]), p[1] + g.t*(q[1]-p[1])]; } }
let snapSkip = null;
const isFilledLine = it => it.type === "line" && it.style.fill && it.style.fill !== "none" && !!closingRing(it);
function handle(x, y, kind){
  ctx.setLineDash([]); ctx.beginPath();
  if(kind === "mid"){ ctx.arc(x, y, 5, 0, Math.PI*2); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = SEL; ctx.stroke(); return; }
  ctx.rect(x - 6, y - 6, 12, 12); ctx.fillStyle = kind === "on" ? SEL : "#fff"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = SEL; ctx.stroke(); }
function handlesOf(it){   // [{p, kind, i}] in map coords
  const h = [];
  if(it.type === "pin" || it.type === "well" || it.type === "text"){ if(it.type === "text" && it.leader) h.push({p: it.leader, kind: "leader"}); return h; }
  it.pts.forEach((p, i) => h.push({p, kind: "vtx", i}));
  return h;
}
/* pin labels: right of the pin if clear, otherwise left, above, below or a corner — never on top of another pin or label */
function placePinLabels(e, r){
  const pins = items.filter(i => i.type === "pin" && !(EXP && i.priv));
  ctx.save();
  const info = pins.map(it => { const fs = it.labelSize || 13; ctx.font = `800 ${fs}px Figtree, system-ui, sans-serif`; const st = it.style, s = st.size || 8, [x, y] = Sz(it.pts[0], e, r), isPin = st.shape === "pin";
    const k = st.shape === "ccross" ? 1.5 : 1;
    const sym = isPin ? [x - s*1.35, y - s*3.65, x + s*1.35, y + 1] : [x - s*k - 1, y - s*1.3*k, x + s*k + 1, y + s*k + 1];
    return {it, x, y, s, sym, yc: isPin ? y - s*2.3 : y, w: it.label ? ctx.measureText(it.label).width + 4 : 0, h: fs*1.25}; });
  ctx.restore();
  const hit = (b, c) => !(b[2] < c[0] || b[0] > c[2] || b[3] < c[1] || b[1] > c[3]);
  const taken = info.map(p => p.sym);
  for(const p of info.slice().sort((A, B) => A.x - B.x || A.y - B.y)){
    if(!p.w){ p.it._lab = null; continue; }
    const g = 4, [sx0, sy0, sx1, sy1] = p.sym, w = p.w, h = p.h, cx = (sx0 + sx1)/2;
    const cands = [
      {b: [sx1 + g, p.yc - h/2, sx1 + g + w, p.yc + h/2], x: sx1 + g, y: p.yc, align: "left"},
      {b: [sx0 - g - w, p.yc - h/2, sx0 - g, p.yc + h/2], x: sx0 - g, y: p.yc, align: "right"},
      {b: [cx - w/2, sy0 - g - h, cx + w/2, sy0 - g], x: cx, y: sy0 - g - h/2, align: "center"},
      {b: [cx - w/2, sy1 + g, cx + w/2, sy1 + g + h], x: cx, y: sy1 + g + h/2, align: "center"},
      {b: [sx1, sy0 - h, sx1 + w, sy0], x: sx1, y: sy0 - h/2, align: "left"},
      {b: [sx0 - w, sy0 - h, sx0, sy0], x: sx0, y: sy0 - h/2, align: "right"},
      {b: [sx1, sy1, sx1 + w, sy1 + h], x: sx1, y: sy1 + h/2, align: "left"},
      {b: [sx0 - w, sy1, sx0, sy1 + h], x: sx0, y: sy1 + h/2, align: "right"}];
    const others = taken.filter(t => t !== p.sym);
    const pick = cands.find(c => !others.some(t => hit(c.b, t))) || cands[0];
    p.it._lab = {x: pick.x, y: pick.y, align: pick.align}; taken.push(pick.b);
  }
}
function drawItems(e, r){
  if(!EXP && typeof curMode === "function" && curMode() === "job") return;   // Job info (user, 2026-12-04): the map shows no test holes, pins or drawings there
  if(!EXP && typeof drawPast === "function") drawPast(e, r);   // your past test holes from other jobs (nearby.js) — screen only, under this job's items
  SZ = EXP ? 1 : annoScale();
  placePinLabels(e, r);
  const order = {poly: 0, rect: 0, line: 1, dim: 2, well: 3, pin: 3, text: 4};
  const list = items.filter(i => !(EXP && i.priv)).sort((a, b) => order[a.type] - order[b.type]);   // private pins never go on an export or the report map
  for(const it of list) if(EXP || it.id !== selId) drawItem(it, e, r, false);
  if(EXP) return;
  const s = items.find(i => i.id === selId);
  if(s){ drawItem(s, e, r, true);
    for(const h of handlesOf(s)){ const [x, y] = S(h.p, e, r); handle(x, y, h.kind === "mid" ? "mid" : (h.kind === "vtx" && h.i === selVtx) ? "on" : "vtx"); } }
  if(draft) drawDraft(e, r);
  const og = orthoG && ((draft && hover) || (drag && drag.kind === "vtx")) ? orthoG : null;
  if(og){ const far = W + H; ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.beginPath();
    for(const [pa, pu] of [[og.a, og.u], [og.a2, og.u2]]){ if(!pa) continue; const [ax, ay] = S(pa, e, r), ux = pu[0], uy = -pu[1];
      ctx.moveTo(ax - ux*far, ay - uy*far); ctx.lineTo(ax + ux*far, ay + uy*far); }
    ctx.stroke(); ctx.restore();
    const [hx, hy] = S(draft ? hover : og.p, e, r); txt(orthoG.label, hx + 14, hy - 16, {size: 12, color: "#fff", align: "left", haloColor: "rgba(0,0,0,.85)"}); }
  if(snapPt && (draft || drag)){ const [x, y] = S(snapPt.p, e, r); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI*2); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI*2); ctx.lineWidth = 1; ctx.strokeStyle = "#000"; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); }
}
function drawDraft(e, r){
  const pts = draft.pts.slice(); if(hover) pts.push(hover);
  if(!pts.length) return;
  const st = draft.style, t = draft.type;
  let poly = pts;
  if(t === "rect" && pts.length === 3) poly = rect3(pts[0], pts[1], pts[2]);
  const sp = poly.map(p => S(p, e, r));
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath(); sp.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  const closed = (t === "area" && pts.length > 2) || (t === "rect" && pts.length === 3);
  if(closed){ ctx.closePath(); ctx.fillStyle = hexA(st.color, .15); ctx.fill(); }
  ctx.setLineDash([]); ctx.lineWidth = 4.5; ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.stroke();
  ctx.setLineDash(t === "dim" ? [] : [8, 5]); ctx.lineWidth = 2.2; ctx.strokeStyle = st.color; ctx.stroke(); ctx.setLineDash([]);
  for(const p of draft.pts.map(q => S(q, e, r))){ ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#000"; ctx.stroke(); }
  // live length of the segment being drawn
  if(hover && draft.pts.length){
    const a = draft.pts[draft.pts.length-1], [hx, hy] = S(hover, e, r);
    let s = t === "rect" && poly.length === 4 ? `${fmtFtDim(distFt(poly[0], poly[1]))} × ${fmtFtDim(distFt(poly[1], poly[2]))}` : fmtFt(distFt(a, hover));
    const up = draft.touch ? 64 : 22;
    ctx.save(); ctx.font = "800 14px Figtree, system-ui, sans-serif"; const w = ctx.measureText(s).width + 16;
    const bx = Math.max(4, Math.min(W - w - 4, hx + 14)), by = Math.max(4, hy - up - 13);
    ctx.fillStyle = "rgba(47,36,25,.92)"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, w, 26, 8) : ctx.rect(bx, by, w, 26); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillText(s, bx + 8, by + 13); ctx.restore();
    if(draft.touch){ ctx.beginPath(); ctx.moveTo(hx - 16, hy); ctx.lineTo(hx + 16, hy); ctx.moveTo(hx, hy - 16); ctx.lineTo(hx, hy + 16); ctx.lineWidth = 1.5; ctx.strokeStyle = "#fff"; ctx.stroke(); }
  }
  updateDrawbar();
}
function rectPts(a, b){ return [a, [b[0], a[1]], b, [a[0], b[1]]]; }
function rect3(a, b, c){   // first side a→b (any angle), width = c's distance from that side
  const ux = b[0]-a[0], uy = b[1]-a[1], L = Math.hypot(ux, uy) || 1e-9, nx = -uy/L, ny = ux/L, d = (c[0]-a[0])*nx + (c[1]-a[1])*ny;
  return [a, b, [b[0] + nx*d, b[1] + ny*d], [a[0] + nx*d, a[1] + ny*d]]; }

/* ============================ hit testing ============================ */
function segDistPx(p, a, b){ const dx = b[0]-a[0], dy = b[1]-a[1], L = dx*dx + dy*dy; let t = L ? ((p[0]-a[0])*dx + (p[1]-a[1])*dy)/L : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t*dx, p[1] - a[1] - t*dy); }
function hitTest(px, py, tol){
  if(typeof curMode === "function" && curMode() === "job") return null;   // Job info (user, 2026-12-04): test holes, pins and drawings on the map can't be touched there
  const e = ext(), r = resAt(view.z), P = [px, py];
  const s = items.find(i => i.id === selId);
  if(s){ let best = null;
    for(const h of handlesOf(s)){ const q = S(h.p, e, r), d = Math.hypot(q[0]-px, q[1]-py); if(d <= tol + (h.kind === "mid" ? 0 : 3) && (!best || d < best.d || (best.h.kind === "mid" && h.kind !== "mid"))) best = {d, h}; }
    if(best) return {item: s, ...best.h}; }
  const order = {text: 0, pin: 1, well: 1, dim: 2, line: 3, poly: 4, rect: 4};
  const list = items.slice().sort((a, b) => order[a.type] - order[b.type]);
  if(s) list.unshift(s);
  for(const it of list){
    const sp = it.pts.map(p => S(p, e, r));
    if(it.type === "pin" || it.type === "well" || it.type === "text"){ const bb = it._bb || [sp[0][0]-12, sp[0][1]-12, sp[0][0]+12, sp[0][1]+12];
      if(px >= bb[0] - tol/2 && px <= bb[2] + tol/2 && py >= bb[1] - tol/2 && py <= bb[3] + tol/2) return {item: it, kind: "body"};
      if(it.type === "text" && it.leader){ const q = S(it.leader, e, r), c = sp[0]; if(segDistPx(P, c, q) <= tol*0.7) return {item: it, kind: "body"}; }
      continue; }
    const closed = closedType(it.type), n = closed ? sp.length : sp.length - 1;
    for(let i = 0; i < n; i++) if(segDistPx(P, sp[i], sp[(i+1) % sp.length]) <= tol*0.8) return {item: it, kind: "body"};
    if(closed && it.id === selId && pip([[...sp, sp[0]]], px, py)) return {item: it, kind: "body"};
  }
  return null;
}
/* snapping: vertices and pins first, then nearest point on edges (items and parcel lines) */
function findSnap(px, py, tol, skip){
  if(!snapOn) return null;
  const e = ext(), r = resAt(view.z); let best = null;
  const tryPt = (p, kind) => { const q = S(p, e, r), d = Math.hypot(q[0]-px, q[1]-py); if(d <= tol && (!best || d < best.d)) best = {p, d, kind}; };
  for(const it of items){ if(snapSkip && snapSkip.has(it)) continue; it.pts.forEach((p, i) => { if(!(skip && skip.item === it && skip.i === i)) tryPt(p, "pt"); }); if(it.leader) tryPt(it.leader, "pt"); }
  if(draft) draft.pts.forEach(p => tryPt(p, "pt"));
  const cm = toMap(px, py), tr = tol*r*1.5, near = [cm[0] - tr, cm[1] - tr, cm[0] + tr, cm[1] + tr], parcels = [...selected.values()].filter(f => vis(f.bb, near));   // only shapes near the cursor
  if($("L_parcels").checked && view.z >= LMIN.parcels) for(const f of store.parcels.values()) if(vis(f.bb, near) && !selected.has(f.id)) parcels.push(f);
  for(const f of parcels) for(const ring of f.rings) for(const p of ring) tryPt(p, "pt");
  if(best) return best;
  const edges = [];
  for(const it of items){ if(it.type === "pin" || it.type === "well" || it.type === "text" || (snapSkip && snapSkip.has(it))) continue; const c = closedType(it.type), n = c ? it.pts.length : it.pts.length - 1;
    for(let i = 0; i < n; i++){ if(skip && skip.item === it && (skip.i === i || skip.i === (i+1) % it.pts.length)) continue; edges.push([it.pts[i], it.pts[(i+1) % it.pts.length]]); } }
  for(const f of parcels) for(const ring of f.rings) for(let i = 0; i < ring.length - 1; i++) edges.push([ring[i], ring[i+1]]);
  for(const [a, b] of edges){ const A = S(a, e, r), B = S(b, e, r), dx = B[0]-A[0], dy = B[1]-A[1], L = dx*dx + dy*dy; if(!L) continue;
    const t = Math.max(0, Math.min(1, ((px-A[0])*dx + (py-A[1])*dy)/L)), d = Math.hypot(A[0] + t*dx - px, A[1] + t*dy - py);
    if(d <= tol*0.7 && (!best || d < best.d)) best = {p: [a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1])], d, kind: "edge"}; }
  return best;
}

/* ============================ tools & pointer handling ============================ */
const DRAW_TOOLS = new Set(["line", "polyline", "area", "rect", "dim"]);
const toolTitle = {line: "Line", polyline: "Polyline", area: "Soil area", rect: "Rectangle", dim: "Dimension"};
/* Create Map (user, 2026-12-04): Test hole and Observation in the toolbar instead of Add pin — pick the name / kind, then tap the map */
let placeAt = null, placeWhat = "";
function startPlace(what, fn){ placeAt = fn; placeWhat = what; setTool("pin"); placeAt = fn; xhairSync(); }   // the bar at the top says to tap the map (no second note on top of it)
/* choosing a spot on the map (user, 2026-12-04): a crosshair under the mouse / pen, and under the finger while it's down */
function xhairSync(ev){ const on = tool === "pin" && !!placeAt, x = $("xhair"); document.body.classList.toggle("placing", on);
  if(!on){ x.hidden = true; return; }
  if(ev){ x.hidden = false; x.style.transform = `translate(${Math.round(ev.clientX)}px, ${Math.round(ev.clientY)}px)`; } }
function setTool(t){
  if(t !== "pin") placeAt = null; setTimeout(() => xhairSync(), 0);
  if(draft) finishDraft(true);
  tool = t; hover = null; snapPt = null;
  for(const b of document.querySelectorAll(".tb[data-tool]")) b.setAttribute("aria-pressed", String(b.dataset.tool === t));
  mapEl.classList.toggle("draw", t !== "select");
  if(DRAW_TOOLS.has(t)){ draft = {type: t, pts: [], ...toolStyle(t), touch: false};
    if(!wide()) sheet.classList.remove("open"); }
  if(t === "text" && !mouseMode) note("Tap where the label goes", 3000);
  if(t === "well" && !mouseMode) note("Tap the map where the well is", 3000);
  if(t === "parcel") note(view.z < LMIN.parcels ? "Zoom in to see parcels, then tap the subject parcel" : "Tap the subject parcel (tap again to remove)", 3500);
  updateDrawbar(); schedule(); mapNote();
}
/* with a mouse, drawing hints follow the cursor in a small tip instead of the bar at the top; touch keeps the bar (it has Finish / ✕) */
let mouseMode = window.matchMedia("(pointer: fine)").matches, tipXY = null;
function tipText(){
  const sname = draft && draft.styleId && libGet(draft.styleId) ? libGet(draft.styleId).name : "";
  if(tool === "pin" && !draft) return [placeAt ? `Click to place ${placeWhat}` : "Click to place the pin", "Esc to cancel"];
  if(tool === "text") return ["Click to place a label", "Esc to cancel"];
  if(tool === "well") return ["Click to place a well", "Esc to cancel"];
  if(ppOn && tool === "select") return ["Double-click a parcel to select it", "Double-click again to remove it"];
  if(!draft) return null;
  const t = draft.type, n = draft.pts.length;
  if(n > 0) return null;   // only until the first click — it's there to show which tool is on
  if(t === "rect") return [["Click to start rectangle", "Click the end of the first side", "Click to set the width"][n] || "", n === 0 ? [sname, "Esc to cancel"].filter(Boolean).join(" · ") : "Esc to cancel"];
  if(t === "dim") return [n === 0 ? "Click to start dimension" : "Click to end dimension", "Esc to cancel"];
  if(n === 0) return ["Click to start polyline", [sname, "Esc to cancel"].filter(Boolean).join(" · ")];
  return [`Click to add point ${n + 1}`, n >= 3 ? "Double-click or Enter to finish · click the start to close" : n >= 2 ? "Double-click or Enter to finish" : "Hold Shift to square up · Esc to cancel"];
}
function updateTip(){
  const tip = $("ctip"), s = mouseMode && tipXY ? tipText() : null;
  if(!s){ tip.hidden = true; return; }
  tip.innerHTML = esc(s[0]) + (s[1] ? `<small>${esc(s[1])}</small>` : "");
  tip.hidden = false; tip.style.transform = `translate(${Math.round(tipXY[0] + 18)}px, ${Math.round(tipXY[1] + 20)}px)`;
}
function updateDrawbar(){
  const bar = $("drawbar"); updateTip();
  if(mouseMode){ document.body.classList.toggle("drawing", !!draft || tool === "pin"); bar.hidden = true; $("undoBtn").disabled = !draft && !undo.length; return; }
  document.body.classList.toggle("drawing", !!draft || tool === "pin");
  if(tool === "pin" && !draft){ bar.hidden = false; $("mapnote").textContent = "";
    $("dbT").textContent = placeAt ? "Place " + placeWhat : "Add pin"; $("dbS").textContent = `${wide() ? "Click" : "Tap"} the map where ${placeAt ? placeWhat : $("xyLabel").value.trim() || "the pin"} goes.`; $("dbL").textContent = "";
    $("dbDone").hidden = true; $("dbUndo").hidden = true; $("undoBtn").disabled = !undo.length; return; }
  $("dbDone").textContent = "Finish";
  if(!draft){ bar.hidden = true; $("undoBtn").disabled = !undo.length; return; }
  bar.hidden = false; $("mapnote").textContent = "";
  const t = draft.type, n = draft.pts.length, touch = draft.touch || !wide();
  const sname = draft.styleId && libGet(draft.styleId) ? libGet(draft.styleId).name : ""; $("dbT").textContent = toolTitle[t] + (sname ? " — " + sname : "");
  const how = touch ? (wide() ? "Press, slide and lift to place" : "Slide, lift to place") : "Click to place";
  const which = t === "rect" ? ["the first corner", "the end of the first side", "the width"][n] : n === 0 ? "the first point" : t === "line" || t === "dim" ? "the end point" : "point " + (n + 1);
  $("dbS").textContent = `${how} ${which}${n >= 3 ? " — or tap the first point to close it into an area" : ""}.` + (touch && n === 0 && !wide() ? " Two fingers move the map." : "") + (!touch && n >= 1 && t !== "rect" ? " Hold Shift to square it up." : "");
  let L = "";
  if(n >= 2 && (t === "polyline" || t === "area")) L = "· Total " + fmtFt(lenFt(draft.pts, false));
  $("dbL").textContent = L;
  $("dbDone").hidden = !(t === "polyline" || t === "area"); $("dbDone").disabled = n < (t === "area" ? 3 : 2);
  $("dbUndo").hidden = n === 0;
  $("undoBtn").disabled = false;
}
function draftBack(){ if(!draft) return; if(draft.pts.length) draft.pts.pop(); else { setTool("select"); return; } updateDrawbar(); schedule(); }
function addDraftPoint(p){
  const t = draft.type;
  if(t === "area" && draft.pts.length >= 3){ const e = ext(), r = resAt(view.z), a = S(draft.pts[0], e, r), b = S(p, e, r); if(Math.hypot(a[0]-b[0], a[1]-b[1]) < 14){ finishDraft(); return; } }
  if((t === "polyline") && draft.pts.length >= 2){ const e = ext(), r = resAt(view.z), b = S(p, e, r);
    const f = S(draft.pts[0], e, r); if(draft.pts.length >= 3 && Math.hypot(f[0]-b[0], f[1]-b[1]) < 14){ draft.type = "area"; finishDraft(); return; }
    const l = S(draft.pts[draft.pts.length-1], e, r); if(Math.hypot(l[0]-b[0], l[1]-b[1]) < 6){ finishDraft(); return; } }
  draft.pts.push(p);
  if(((t === "line" || t === "dim") && draft.pts.length === 2) || (t === "rect" && draft.pts.length === 3)) finishDraft();
  else { updateDrawbar(); schedule(); }
}
function finishDraft(cancel){
  const d = draft; if(!d) return;
  draft = null; hover = null; snapPt = null;
  const need = {line: 2, polyline: 2, area: 3, rect: 3, dim: 2}[d.type];
  if(!cancel && d.pts.length >= need){
    const before = snap();
    const type = d.type === "polyline" ? "line" : d.type === "area" ? "poly" : d.type;
    let pts = d.pts; if(type === "rect") pts = rect3(pts[0], pts[1], pts[2]);
    if(type === "rect" && (distFt(pts[0], pts[1]) < 0.3 || distFt(pts[1], pts[2]) < 0.3)) { /* too small */ }
    else {
      const it = {id: nextId++, type, pts, style: {...d.style}, label: "", legend: d.legend || "", styleId: d.styleId || null, ...(d.noLegend ? {noLegend: true} : {})};
      items.push(it); selId = it.id; selVtx = -1; commit(before);
    }
  }
  if(!cancel && tool !== "select"){ setTool("select"); renderPanel(); return; }   // done drawing: straight back to Select, with the new item selected
  updateDrawbar(); schedule();
}
function nextAreaLetter(){ const used = new Set(items.filter(i => closedType(i.type)).map(i => i.label));
  for(let k = 0; k < 702; k++){ const s = k < 26 ? String.fromCharCode(65 + k) : String.fromCharCode(64 + Math.floor(k/26)) + String.fromCharCode(65 + k % 26); if(!used.has(s)) return s; } return ""; }
function nextHoleLabel(prefix = holePrefix()){ const re = new RegExp("^" + prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*(\\d+)\\s*$", "i"); let n = 0;
  for(const i of items) if(i.type === "pin"){ const m = re.exec(i.label || ""); if(m) n = Math.max(n, +m[1]); } return (prefix ? prefix + " " : "") + (n + 1); }
function addPin(p, label, kind, style){
  const it = {id: nextId++, type: "pin", pts: [p], style: {...styleFor("pin"), ...(style || {})}, label: label || nextHoleLabel(), kind: kind || "hole", legend: ""};
  items.push(it); return it;
}

/* ---- pointer events ---- */
/* fingers wobble (user, 2026-12-03): on a touch screen the map only starts to pan once a finger has moved SLOP px, and anything shorter is a tap */
const SLOP = 14; let tDown = null, tMax = 0, tPan = true;
const tapped = () => tPan ? moved < 6 : tMax < SLOP;
const mapEl = $("map"), ptrs = new Map(); let pinch = null, moved = 0, loadTimer = 0, drag = null, downAt = null, multi = false;
const rel = ev => { const b = mapEl.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
const toMap = (px, py) => { const r = resAt(view.z), e = ext(); return [e[0] + px*r, e[3] - py*r]; };
const tolFor = ev => ev.pointerType === "mouse" ? 9 : 20;
function pointAt(px, py, ev, skip){
  orthoG = null;
  if(ev && ev.shiftKey && !draft && skip && skip.item && ["line", "poly", "dim"].includes(skip.item.type)){   // Shift while moving a corner
    const o = editSnap(skip.item, skip.i, toMap(px, py), px, py); if(o){ snapPt = null; orthoG = o; return o.p; } }
  const nearFirst = () => { if(draft.pts.length < 3) return false; const f = S(draft.pts[0], ext(), resAt(view.z)); return Math.hypot(f[0] - px, f[1] - py) < 14; };
  if(draft && draft.pts.length >= 3 && draft.type !== "rect" && draft.type !== "dim" && !(ev && ev.altKey) && !nearFirst()){   // the corner that makes a square/rectangle back to your start
    const sc = squareCorner();
    if(sc){ const q = S(sc.p, ext(), resAt(view.z)), lim = (ev && ev.shiftKey ? 24 : 12)*(ev && ev.pointerType !== "mouse" && ev.pointerType ? 1.6 : 1);
      const f = S(draft.pts[0], ext(), resAt(view.z));
      if(Math.hypot(q[0] - px, q[1] - py) < lim && Math.hypot(q[0] - f[0], q[1] - f[1]) > 14){ snapPt = {p: sc.p}; orthoG = sc; return sc.p.slice(); } } }
  if(ev && ev.shiftKey && draft && draft.pts.length && draft.type !== "rect" && !nearFirst()){   // Shift: square up the new segment
    const o = orthoSnap(toMap(px, py)); if(o){ snapPt = null; orthoG = o; return o.p; } }
  snapPt = ev && ev.altKey ? null : findSnap(px, py, ev && ev.pointerType !== "mouse" ? 22 : 13, skip);
  return snapPt ? snapPt.p.slice() : toMap(px, py);
}
/* Shift while drawing: lock the next segment horizontal/vertical, or square / parallel to the last segment (or the first one),
   only when you're within a few degrees of one */
function squareCorner(){   // point where the next side is square to the last side AND the closing side is square to the first side
  const P = draft.pts, a = P[P.length - 1], b = P[P.length - 2], f0 = P[0], f1 = P[1];
  const d1 = [-(a[1] - b[1]), a[0] - b[0]], d2 = [-(f1[1] - f0[1]), f1[0] - f0[0]];
  const den = d1[0]*d2[1] - d1[1]*d2[0]; if(Math.abs(den) < 1e-9) return null;
  const s = ((f0[0] - a[0])*d2[1] - (f0[1] - a[1])*d2[0])/den, p = [a[0] + d1[0]*s, a[1] + d1[1]*s];
  const L = Math.hypot(...d1); if(Math.hypot(p[0] - a[0], p[1] - a[1]) < 0.05 || Math.hypot(p[0] - f0[0], p[1] - f0[1]) < 0.05) return null;
  return {p, a, u: [d1[0]/L, d1[1]/L], label: "Square corner"};
}
/* Shift while dragging a corner: line it up with the corners on either side — horizontal / vertical / square / in line,
   and where both sides can line up at once, the exact spot where they cross (a true square corner) */
function editSnap(it, i, p, px, py){
  const P = it.pts, n = P.length, closed = it.type === "poly", HV = 4, REL = 6;
  const nb = k => closed ? P[(k + n) % n] : (k >= 0 && k < n ? P[k] : null);
  const linesFrom = (a, far) => { if(!a) return []; const L = [[0, "Horizontal", HV], [Math.PI/2, "Vertical", HV]];
    if(far){ const t = Math.atan2(a[1] - far[1], a[0] - far[0]); L.push([t + Math.PI/2, "Square", REL], [t, "In line", REL]); }
    return L.map(([c, label, tol]) => ({a, c, label, tol})); };
  const prev = nb(i - 1), next = nb(i + 1);
  const cands = [...linesFrom(prev, nb(i - 2) !== p ? nb(i - 2) : null), ...linesFrom(next, nb(i + 2))].filter(l => l.a !== P[i]);
  const off = l => { const ang = Math.atan2(p[1] - l.a[1], p[0] - l.a[0]); let d = Math.abs(((ang - l.c) % Math.PI + Math.PI) % Math.PI); return Math.min(d, Math.PI - d); };
  const ok = cands.filter(l => off(l) <= l.tol*Math.PI/180);
  // both sides at once: intersection of a line through the previous corner and one through the next
  const e = ext(), r = resAt(view.z); let best = null;
  for(const A of cands) for(const B of cands){ if(A.a === B.a || A.a !== prev || B.a !== next) continue;
    const ua = [Math.cos(A.c), Math.sin(A.c)], ub = [Math.cos(B.c), Math.sin(B.c)], den = ua[0]*ub[1] - ua[1]*ub[0]; if(Math.abs(den) < 1e-6) continue;
    const t = ((B.a[0] - A.a[0])*ub[1] - (B.a[1] - A.a[1])*ub[0])/den, q = [A.a[0] + ua[0]*t, A.a[1] + ua[1]*t], s = S(q, e, r), d = Math.hypot(s[0] - px, s[1] - py);
    if(d < 16 && (!best || d < best.d)) best = {d, p: q, a: A.a, u: ua, a2: B.a, u2: ub, label: A.label === B.label ? A.label : A.label + " + " + B.label.toLowerCase()}; }
  if(best) return best;
  if(!ok.length) return null;
  const l = ok.sort((x, y) => off(x) - off(y))[0], u = [Math.cos(l.c), Math.sin(l.c)], t = (p[0] - l.a[0])*u[0] + (p[1] - l.a[1])*u[1];
  return {p: [l.a[0] + u[0]*t, l.a[1] + u[1]*t], a: l.a, u, label: l.label};
}
function orthoSnap(p){
  const pts = draft.pts, a = pts[pts.length - 1], dx = p[0] - a[0], dy = p[1] - a[1];
  if(Math.hypot(dx, dy) < 1e-6) return null;
  const ang = Math.atan2(dy, dx), HV = 4, REL = 6;   // degrees: how close you must be before it locks
  const cands = [[0, "Horizontal", HV], [Math.PI/2, "Vertical", HV]];
  if(pts.length >= 2){ const b = pts[pts.length - 2], t = Math.atan2(a[1] - b[1], a[0] - b[0]); cands.push([t + Math.PI/2, "Square to last side", REL], [t, "In line with last side", REL]); }
  if(pts.length >= 3){ const t = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]); cands.push([t + Math.PI/2, "Square to first side", REL], [t, "Parallel to first side", REL]); }
  let best = null;
  for(const [c, label, tol] of cands){ let d = Math.abs(((ang - c) % Math.PI + Math.PI) % Math.PI); d = Math.min(d, Math.PI - d);
    if(d <= tol*Math.PI/180 && (!best || d < best.d - 1e-9)) best = {d, c, label}; }
  if(!best) return null;
  const u = [Math.cos(best.c), Math.sin(best.c)], t = dx*u[0] + dy*u[1];
  return {p: [a[0] + u[0]*t, a[1] + u[1]*t], a, u, label: best.label};
}
mapEl.addEventListener("pointerdown", ev => {
  if(ev.button > 0) return;
  mapEl.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId, rel(ev)); moved = 0; pinch = null; tDown = rel(ev); tMax = 0; tPan = ev.pointerType === "mouse";
  $("sres").hidden = true; if(follow){ follow = false; setLocBtn(); }
  closeMenu();
  const p = rel(ev);
  if(ptrs.size > 1){ multi = true; drag = null; if(draft){ hover = null; snapPt = null; } schedule(); return; }
  multi = false; downAt = p;
  if(draft && ev.pointerType !== "mouse"){ draft.touch = true; hover = pointAt(p[0], p[1], ev); schedule(); return; }
  if(tool === "select" && !meas){   // while measuring, taps only measure (the map still pans and zooms)
    const h = hitTest(p[0], p[1], tolFor(ev));
    if(h){ const it = h.item;
      if(it.type === "pin" && curMode() !== "map") h.kind = "body";
      if(h.kind === "mid"){ drag = {kind: "mid", item: it, i: h.i, before: snap(), started: false}; }
      else if(h.kind === "vtx"){ drag = {kind: "vtx", item: it, i: h.i, before: snap(), started: false, glue: gluedEnds(it)}; selVtx = h.i; }
      else if(h.kind === "leader"){ drag = {kind: "leader", item: it, before: snap(), started: false}; }
      else { drag = {kind: "body", item: it, before: snap(), start: toMap(p[0], p[1]), orig: it.pts.map(q => q.slice()), lead: it.leader && it.leader.slice(), started: false, wasSel: selId === it.id, glue: gluedEnds(it)};
        if(it.type === "pin" && curMode() !== "map"){ hidePinMenu(); const d0 = drag; drag.hold = true; drag.armed = false;   // field modes: a pin only moves after a press-and-hold
          setTimeout(() => { if(drag === d0 && !d0.started && (tPan ? moved < 8 : tMax < SLOP)){ d0.armed = true; try { navigator.vibrate && navigator.vibrate(25); } catch(e){} note(`Moving ${it.label || "point"} — drag it, then let go`, 2500); } }, 450); }
        if(selId !== it.id){ selId = it.id; selVtx = -1; renderPanel(); } }
      schedule(); return; }
  }
  mapEl.classList.add("drag");
});
mapEl.addEventListener("pointermove", ev => {
  const p = rel(ev);
  if(!ptrs.has(ev.pointerId)){   // hover (mouse)
    const ll = toLL(...toMap(p[0], p[1])); $("coords").textContent = `${ll[1].toFixed(6)}, ${ll[0].toFixed(6)}`;
    lastHover = {p, alt: ev.altKey};
    if(typeof meas !== "undefined" && meas && meas.pts.length) measHoverAt(toMap(p[0], p[1]));   // measuring: the live leg follows a hovering stylus / mouse
    if(draft){ hover = pointAt(p[0], p[1], ev); scheduleItems(); }
    else if(tool === "select"){ const h = hitTest(p[0], p[1], 9); mapEl.classList.toggle("over", !!h && h.kind === "body"); mapEl.classList.toggle("vtx", !!h && h.kind !== "body"); }
    else if(tool === "pin" || tool === "text" || tool === "well"){ const sp = findSnap(p[0], p[1], 13); if(!!sp !== !!snapPt || (sp && snapPt && sp.p !== snapPt.p)){ snapPt = sp; scheduleItems(); } }
    return; }
  const prev = ptrs.get(ev.pointerId); ptrs.set(ev.pointerId, p);
  if(ptrs.size === 2){ const [a, b] = [...ptrs.values()], d = Math.hypot(a[0]-b[0], a[1]-b[1]), m = [(a[0]+b[0])/2, (a[1]+b[1])/2];
    if(pinch){ zoomAbout(m[0], m[1], Math.log2(d/pinch.d)); const r = resAt(view.z); view.cx -= (m[0]-pinch.m[0])*r; view.cy += (m[1]-pinch.m[1])*r; }
    pinch = {d, m}; moved += 10; return; }
  if(ptrs.size !== 1 || multi) return;
  moved += Math.abs(p[0]-prev[0]) + Math.abs(p[1]-prev[1]); if(tDown) tMax = Math.max(tMax, Math.hypot(p[0]-tDown[0], p[1]-tDown[1]));
  if(draft && draft.touch && ev.pointerType !== "mouse"){ hover = pointAt(p[0], p[1], ev); schedule(); return; }
  if(drag){
    if(!drag.started && (tPan ? moved < 5 : tMax < SLOP)) return;
    if(drag.hold && !drag.armed){ drag = null; mapEl.classList.add("drag"); return; }   // moved before the hold: pan the map instead
    if(!drag.started && !drag.hold && ev.pointerType !== "mouse" && !drag.wasSel && drag.kind === "body"){ drag = null; mapEl.classList.add("drag"); return; }   // touch: first tap selects, then drag
    drag.started = true; const it = drag.item; snapSkip = drag.glue && drag.glue.length ? new Set(drag.glue.map(g => g.L)) : null;
    if(drag.kind === "mid"){ it.pts.splice(drag.i + 1, 0, toMap(p[0], p[1])); drag = {...drag, kind: "vtx", i: drag.i + 1}; selVtx = drag.i; }
    if(drag.kind === "vtx"){ const q = pointAt(p[0], p[1], ev, {item: it, i: drag.i}); if(it.type === "rect") rectDrag(it, drag.i, q); else it.pts[drag.i] = q; }
    else if(drag.kind === "leader"){ it.leader = pointAt(p[0], p[1], ev); }
    else if(drag.kind === "body"){ const q = toMap(p[0], p[1]), dx = q[0] - drag.start[0], dy = q[1] - drag.start[1];
      let ox = dx, oy = dy;
      if((it.type === "pin" || it.type === "well") && snapOn && !ev.altKey){ const s0 = S([drag.orig[0][0] + dx, drag.orig[0][1] + dy], ext(), resAt(view.z)); const sn = findSnap(s0[0], s0[1], ev.pointerType === "mouse" ? 10 : 16, {item: it, i: 0}); snapPt = sn; if(sn){ ox = sn.p[0] - drag.orig[0][0]; oy = sn.p[1] - drag.orig[0][1]; } }
      it.pts = drag.orig.map(o => [o[0] + ox, o[1] + oy]); if(drag.lead && it.type !== "text") it.leader = [drag.lead[0] + ox, drag.lead[1] + oy]; }
    if(drag && drag.glue && drag.glue.length) applyGlue(it, drag.glue);
    scheduleItems(); if(it.id === selId) renderPropsLive(); return; }
  if(!tPan){ if(tMax < SLOP) return; tPan = true; const r = resAt(view.z); view.cx -= (p[0]-tDown[0])*r; view.cy += (p[1]-tDown[1])*r; changedSoon(); return; }   // touch: the pan starts here, catching up the slop
  const r = resAt(view.z); view.cx -= (p[0]-prev[0])*r; view.cy += (p[1]-prev[1])*r; changedSoon();
});
function rectDrag(it, i, q){   // keep it a rectangle: opposite corner stays, sides keep their directions
  const o = it.pts[(i+2) % 4], a = it.pts[(i+1) % 4], b = it.pts[(i+3) % 4];
  const u = [a[0]-o[0], a[1]-o[1]], v = [b[0]-o[0], b[1]-o[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
  const uu = [u[0]/lu, u[1]/lu], vv = [v[0]/lv, v[1]/lv], d = [q[0]-o[0], q[1]-o[1]];
  const pu = d[0]*uu[0] + d[1]*uu[1], pv = d[0]*vv[0] + d[1]*vv[1];
  it.pts[i] = [o[0] + uu[0]*pu + vv[0]*pv, o[1] + uu[1]*pu + vv[1]*pv];
  it.pts[(i+1) % 4] = [o[0] + uu[0]*pu, o[1] + uu[1]*pu];
  it.pts[(i+3) % 4] = [o[0] + vv[0]*pv, o[1] + vv[1]*pv];
}
const up = ev => {
  if(!ptrs.has(ev.pointerId)) return;
  const p = rel(ev), single = ptrs.size === 1 && !multi; ptrs.delete(ev.pointerId); pinch = null;
  if(!ptrs.size){ mapEl.classList.remove("drag"); }
  if(ev.type !== "pointerup"){ drag = null; if(draft) hover = null; schedule(); if(!ptrs.size) multi = false; return; }
  if(!single){ if(!ptrs.size) multi = false; return; }
  if(draft && draft.touch && ev.pointerType !== "mouse"){ if(hover) addDraftPoint(hover); hover = null; snapPt = null; schedule(); return; }
  if(drag){ const d = drag; drag = null; snapPt = null; snapSkip = null; orthoG = null;
    if(d.started){ commit(d.before); }
    else if(d.kind === "vtx"){ selVtx = d.i; renderPanel(); }
    else if(d.kind === "body"){ selId = d.item.id; if(curMode() === "map") propsOpenFor = d.item.id; renderPanel();
      if(curMode() === "evaluate" && d.item.type === "pin"){ if(!d.armed){ const it = d.item; afterTap(() => openPinReport(it)); } }   // Evaluate (user): a tap on a pin opens its soil report
      else if(curMode() !== "map" && d.item.type === "pin"){ if(!d.armed) showPinMenu(d.item); } else if(!wide() && !sheet.classList.contains("open")) sheet.classList.add("open"); }
    schedule(); return; }
  if(tapped()){ const ph = tool === "select" && !meas && typeof pastAt === "function" ? pastAt(p[0], p[1]) : null;   // a past test hole from another job
    if(ph){ showPast(ph, ev.clientX, ev.clientY); return; } clickMap(p[0], p[1], ev); }
};
mapEl.addEventListener("pointerup", up); mapEl.addEventListener("pointercancel", up);
for(const e of ["pointerdown", "pointermove"]) mapEl.addEventListener(e, ev => { if(placeAt) xhairSync(ev); }, {passive: true});
mapEl.addEventListener("pointerleave", () => { if(placeAt) $("xhair").hidden = true; });
mapEl.addEventListener("pointerleave", () => { if(typeof measHoverOff === "function") measHoverOff(); if(!ptrs.size){ $("coords").textContent = ""; if(draft && !draft.touch){ hover = null; schedule(); } } });
mapEl.addEventListener("wheel", ev => { ev.preventDefault(); const [x, y] = rel(ev); zoomAbout(x, y, -ev.deltaY*(ev.deltaMode === 1 ? 0.05 : 0.0022)); if(draft && hover){ hover = pointAt(x, y, ev); } }, {passive:false});
mapEl.addEventListener("dblclick", ev => { ev.preventDefault(); if(draft){ if(draft.type === "polyline" || draft.type === "area") finishDraft(); return; } if(tool === "select" && !ppOn && !(typeof meas !== "undefined" && meas)){ const [x, y] = rel(ev); if(!hitTest(x, y, 9)) zoomAbout(x, y, 1); } });   // Job info tab: a double-click picks the parcel instead
mapEl.addEventListener("contextmenu", ev => { if(draft){ ev.preventDefault(); draftBack(); } });
new ResizeObserver(resize).observe(mapEl);

/* two parcels touch when a corner of one lies on (within ~2 m of) the other's boundary */
function parcelsTouch(a, b, tol = 2.5){
  if(a.bb[0] > b.bb[2] + tol || b.bb[0] > a.bb[2] + tol || a.bb[1] > b.bb[3] + tol || b.bb[1] > a.bb[3] + tol) return false;
  const near = (p, rings) => rings.some(r => { for(let i = 1; i < r.length; i++){ const [x1, y1] = r[i-1], [x2, y2] = r[i], dx = x2 - x1, dy = y2 - y1, L = dx*dx + dy*dy;
      const t = L ? Math.max(0, Math.min(1, ((p[0]-x1)*dx + (p[1]-y1)*dy)/L)) : 0; if(Math.hypot(p[0] - x1 - t*dx, p[1] - y1 - t*dy) <= tol) return true; } return false; });
  return a.rings.some(r => r.some(p => near(p, b.rings))) || b.rings.some(r => r.some(p => near(p, a.rings))); }
function toggleParcelAt(px, py){
  if(view.z < LMIN.parcels){ note("Zoom in closer to pick a parcel"); return; }
  const [x, y] = toMap(px, py);
  for(const f of store.parcels.values()) if(x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && pip(f.rings, x, y)){
    const before = snap();
    /* the job's parcels touch each other (user): a parcel away from the picked ones replaces them (user, 2026-12-04 — it used to be refused) */
    if(!selected.has(f.id) && selected.size && ![...selected.values()].some(g => parcelsTouch(f, g))){ const n = selected.size; selected.clear();
      note(`Switched to this parcel — the ${n > 1 ? n + " parcels" : "parcel"} picked before ${n > 1 ? "aren't" : "isn't"} next to it.`, 4000); }
    if(selected.has(f.id)) selected.delete(f.id); else { selected.set(f.id, f); subjectChanged(f); } commit(before); return; }
  note("No parcel there"); }
/* open something from a finger lifting off the map only after that tap's own click has gone by — otherwise the click lands on a box in what
   just opened and the keyboard pops up (user, 2026-12-04: tapping a test hole in Evaluate brought the keyboard up) */
function afterTap(fn){ let done = false; const go = () => { if(done) return; done = true; removeEventListener("click", onClick, true); fn(); };
  const onClick = () => setTimeout(go, 0); addEventListener("click", onClick, true); setTimeout(go, 350); }
function clickMap(px, py, ev){
  if(meas){ measTap(pointAt(px, py, ev)); return; }
  if(draft){ addDraftPoint(pointAt(px, py, ev)); return; }
  if(tool === "pin" && placeAt){ const p = pointAt(px, py, ev), f = placeAt; snapPt = null; placeAt = null; setTool("select"); f(p); return; }   // Create Map: put the test hole / observation here
  if(tool === "pin"){ const p = pointAt(px, py, ev); snapPt = null; if(xyPicking) xyPicked(p); else setTool("select"); return; }
  if(tool === "text"){ const p = pointAt(px, py, ev); snapPt = null; openText(null, p); return; }
  if(tool === "well"){ const p = pointAt(px, py, ev); snapPt = null; const before = snap();   // drop a well where you click, last-used colour and circle size
    const it = {id: nextId++, type: "well", pts: [p], style: styleFor("well"), label: "WELL", legend: ""}; items.push(it); selId = it.id; selVtx = -1; commit(before); setTool("select"); return; }
  if(tool === "parcel"){
    if(view.z < LMIN.parcels){ note("Zoom in closer to pick a parcel"); return; }
    const [x, y] = toMap(px, py);
    toggleParcelAt(px, py); return; }
  if(ppOn && tool === "select" && ppDoubleTap(px, py)) return;   // Job info tab: double-tap a parcel to pick / unpick it (user)
  if(tool === "select"){ if(selId !== null){ selId = null; selVtx = -1; renderPanel(); schedule(); }
    const s = soilLabelAt(px, py); if(s){ afterTap(() => openSoilInfo(s)); return; } }   // after the tap's own click — it used to land on the box's backdrop and close it (user: "flashes and goes away")   // a tap on a soil label: its full description (user, 2026-12-04 — no more pop-up for a tap anywhere in a soil area)
}

/* keyboard */
const typing = () => { const a = document.activeElement; return a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable); };
document.addEventListener("keydown", ev => {
  if(PV.open){ if(ev.key === "Escape" && !typing()) closePreview(); return; }
  if(ev.key === "Escape"){ $("sres").hidden = true; closeMenu();
    if(!$("toolMenu").hidden){ closeToolMenu(); return; }
    for(const d of ["impDlg","xyDlg","txtDlg","libDlg"]) if(!$(d).hidden){ $(d).hidden = true; return; }
    if(!$("layDlg").hidden){ $("layDlg").hidden = true; return; }
    if(draft){ if(draft.pts.length) { draft.pts = []; updateDrawbar(); schedule(); } else setTool("select"); return; }
    if(xyPicking){ xyPickCancel(); return; }
    if(tool !== "select"){ setTool("select"); return; }
    if(selId !== null){ selId = null; selVtx = -1; renderPanel(); schedule(); } return; }
  if(typing()) return;
  const k = ev.key.toLowerCase();
  if((ev.ctrlKey || ev.metaKey) && k === "z"){ ev.preventDefault(); ev.shiftKey ? doRedo() : doUndo(); return; }
  if((ev.ctrlKey || ev.metaKey) && k === "y"){ ev.preventDefault(); doRedo(); return; }
  if(ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if(k === "enter" && draft){ if(draft.type === "polyline" || draft.type === "area") finishDraft(); return; }
  if((k === "delete" || k === "backspace") && !draft && selId !== null){ ev.preventDefault(); if(selVtx >= 0) deleteVertex(); else deleteItem(selId); return; }
  if(k === "backspace" && draft){ ev.preventDefault(); draftBack(); return; }
  const map = {v: "select", l: "polyline", o: "polyline", r: "rect", d: "dim", t: "text", w: "well"};
  if(k === "p"){ openXY(); return; }
  if(map[k] === "polyline" || map[k] === "rect"){ startDrawing(map[k]); return; }
  if(map[k]) setTool(map[k]);
});
/* a test hole whose soil log has anything filled in asks first, however it's deleted (user, 2026-12-04) */
function holeHasData(it){ const f = it && it.field; if(!f) return false;
  return (f.hz || []).some(h => h && Object.entries(h).some(([k, v]) => v != null && String(v).trim() !== "" && k !== "id")) || !!(f.notes && String(f.notes).trim()); }
function deleteItem(id, asked){ const it0 = items.find(i => i.id === id); if(!it0) return;
  if(!asked && it0.type === "pin" && (it0.kind || "hole") === "hole" && holeHasData(it0) && !confirm(`Delete ${it0.label || "this test hole"}? It goes to the Trash with its soil report — you can restore it for 30 days.`)) return;
  trashPut(it0);
  const before = snap(); items = items.filter(i => i.id !== id); if(selId === id){ selId = null; selVtx = -1; } commit(before);
  note(`${it0.label || TYPE_NAME[it0.type] || "Item"} moved to the Trash`, 3000); }
/* ---- Trash (user, 2026-12-04): anything deleted from the map — test holes (with their soil report), observations, pins, lines, areas,
   labels — goes to the job's Trash (meta.trash, kept and synced with the job) and can be restored; it empties itself after 30 days. ---- */
const TRASH_DAYS = 30;
function trashList(){ const now = Date.now(), ids = new Set(items.map(i => i.id));   // an item that came back by Undo isn't in the Trash any more
  const t = (meta.trash || []).filter(x => x && x.it && now - x.at < TRASH_DAYS*864e5 && !ids.has(x.it.id));
  if(t.length !== (meta.trash || []).length) meta.trash = t; return t; }
function trashPut(it){ meta.trash = [...trashList(), {at: Date.now(), it: JSON.parse(JSON.stringify(it))}]; }
function trashRestore(k){ const t = trashList(), x = t[k]; if(!x) return; const it = JSON.parse(JSON.stringify(x.it));
  if(items.some(i => i.id === it.id)) it.id = nextId++;
  const before = snap(); items.push(it); meta.trash = t.filter((_, i) => i !== k); selId = it.id; selVtx = -1; commit(before);
  note(`${it.label || TYPE_NAME[it.type] || "Item"} restored`, 2500); renderTrash(); }
function trashWhat(it){ return it.type === "pin" ? (it.priv ? "Private pin" : (it.kind || "hole") === "hole" ? "Test hole" + (it.field && (it.field.hz || []).length ? " · with its soil report" : "") : it.kind === "well" ? "Well" : "Observation") : TYPE_NAME[it.type] || "Item"; }
function renderTrash(){ const t = trashList(), B = $("trashBody"); if(!B) return;
  B.innerHTML = t.length ? `<ul class="replist">${t.map((x, k) => ({x, k})).reverse().map(({x, k}) => `<li><div><b>${esc(x.it.label || TYPE_NAME[x.it.type] || "Item")}</b><span>${esc(trashWhat(x.it))} · deleted ${fmtDate(x.at)} · goes for good ${fmtDate(x.at + TRASH_DAYS*864e5)}</span></div><button type="button" class="btn sm" data-tr="${k}">Restore</button></li>`).join("")}</ul>`
    : `<p class="hint">The Trash is empty. Anything you delete from the map comes here for 30 days.</p>`;
  $("trashEmpty").hidden = !t.length; }
function openTrash(){ renderTrash(); $("trashDlg").hidden = false; }
$("trashBody").addEventListener("click", ev => { const b = ev.target.closest("[data-tr]"); if(b) trashRestore(+b.dataset.tr); });
$("trashX").addEventListener("click", () => { $("trashDlg").hidden = true; });
$("trashEmpty").addEventListener("click", () => { if(!confirm("Empty the Trash? Everything in it is deleted for good.")) return; meta.trash = []; touched(); renderTrash(); });
function deleteVertex(){ const it = items.find(i => i.id === selId); if(!it || selVtx < 0) return;
  const min = it.type === "poly" ? 3 : it.type === "line" ? 2 : 99; if(it.pts.length <= min){ note(`A ${TYPE_NAME[it.type].toLowerCase()} needs at least ${min} points`); return; }
  const before = snap(); it.pts.splice(selVtx, 1); selVtx = -1; commit(before); }

/* toolbar: centered on the page, nudged right to clear the search box, icons only if it can't fit */
function layoutToolbar(){
  const tb = $("toolbar");
  if(!wide()){ tb.classList.remove("compact"); tb.style.left = ""; requestAnimationFrame(fitTools); return; }
  if(!tb.getClientRects().length){ tb.style.left = ""; tb.style.top = ""; return; }   // hidden (not Soil map mode): placed when it shows again (applyMode)
  // right of the side panel and the search bar (always showing on computers); on a narrower window, a second row under the search bar
  const sheetR = $("sheet").getBoundingClientRect().right, f = $("f").getBoundingClientRect(), noSearch = !f.width && !document.body.classList.contains("office");
  tb.classList.remove("wrap2"); tb.style.width = "";
  if(noSearch){   // Create Map (user, 2026-12-03): no search bar — the tools sit centred over the map, between the side panel and the round buttons
    const lo = Math.max(sheetR, 400) + 12, hi = innerWidth - 68, room = hi - lo; tb.style.top = "";
    tb.classList.remove("compact", "wrap2"); tb.style.width = ""; tb.style.left = lo + "px"; if(tb.scrollWidth > room) tb.classList.add("compact");
    if(tb.scrollWidth > room){ tb.classList.add("wrap2"); tb.style.width = room + "px"; }   // an upright tablet: two rows, so Create map never runs off the screen
    requestAnimationFrame(fitTools); const w = Math.min(tb.scrollWidth, room); tb.style.left = Math.round(lo + (room - w)/2) + "px";
    document.body.style.setProperty("--tbb", Math.round(tb.getBoundingClientRect().bottom + 10) + "px"); return; }   // notes and the drawing bar go under it
  let minL = Math.max(sheetR, f.right, 400) + 12, room = innerWidth - minL - 12; tb.style.top = "";
  if(room < 440){ minL = Math.max(sheetR, 400) + 12; room = innerWidth - minL - 74; tb.style.top = Math.round(f.bottom + 8) + "px"; }
  tb.classList.remove("compact"); tb.style.left = minL + "px";
  if(tb.scrollWidth > room) tb.classList.add("compact");
  requestAnimationFrame(fitTools);
  const w = Math.min(tb.scrollWidth, room);
  tb.style.left = Math.max(minL, (innerWidth - w)/2) + "px";
}
addEventListener("resize", layoutToolbar);
/* the round buttons on the right: if they'd run off the screen (or under the bottom panel), wrap them into a second column */
function fitTools(){ const t = document.querySelector(".tools"); if(!t) return;
  t.style.gridAutoFlow = ""; t.style.gridTemplateRows = ""; t.style.removeProperty("top");
  /* an upright tablet: the search (and the Job info tab's parcel note under it) reaches the round map buttons — they step down below it */
  { const b0 = [...t.children].find(b => b.offsetParent);
    if(b0){ const tr = b0.getBoundingClientRect(); let bot = 0;
      for(const el of [document.querySelector(".search .sbar"), $("ppBar"), $("measBar")]){ if(!el || !el.getClientRects().length) continue; const a = el.getBoundingClientRect();
        if(a.width && a.right > tr.left - 4 && a.left < tr.right && a.top < tr.bottom + 200) bot = Math.max(bot, a.bottom); }
      if(bot && tr.top < bot + 6) t.style.setProperty("top", Math.round(bot + 10) + "px", "important"); } }
  const bs = [...t.children].filter(b => b.offsetParent); if(bs.length < 2) return;
  const r0 = bs[0].getBoundingClientRect(), gap = parseFloat(getComputedStyle(t).rowGap) || 8, sh = $("sheet"), sr = sh.getBoundingClientRect();
  let limit = innerHeight - 8; if(!wide() && sh.offsetParent && sr.top < innerHeight - 4) limit = Math.min(limit, sr.top - 8);
  { const eb = $("evalBar"); if(eb && !eb.hidden && eb.getClientRects().length){ const er = eb.getBoundingClientRect(); if(er.left < r0.right && er.right > r0.left) limit = Math.min(limit, er.top - 8); } }   // Evaluate buttons bottom right
  const att = document.querySelector(".attr"); if(att && att.offsetParent){ const ar = att.getBoundingClientRect(); if(ar.left < r0.right && ar.top < limit) limit = Math.min(limit, ar.top - 4); }
  const rows = Math.max(1, Math.floor((limit - r0.top + gap)/(r0.height + gap)));
  if(rows < bs.length){ t.style.gridAutoFlow = "column"; t.style.gridTemplateRows = `repeat(${rows}, auto)`; } }
addEventListener("resize", () => requestAnimationFrame(fitTools));
$("sheet").addEventListener("transitionend", fitTools);

/* toolbar buttons */
for(const b of document.querySelectorAll(".tb[data-tool]")) b.addEventListener("click", () => { const t = b.dataset.tool;
  if(t === tool && t !== "select"){ setTool("select"); closeToolMenu(); return; }
  if(t === "polyline" || t === "rect"){ startDrawing(t); openToolMenu(b, t); return; }   // last style used; the menu is optional
  if(t === "pin"){ closeToolMenu(); if(draft) setTool("select"); openXY(); return; }
  closeToolMenu(); setTool(t); });
snapOn = true;   // snapping is always on (hold Alt while clicking to place a point freely)
$("undoBtn").addEventListener("click", doUndo); $("redoBtn").addEventListener("click", doRedo);
$("dbUndo").addEventListener("click", draftBack); $("dbDone").addEventListener("click", () => finishDraft()); $("dbX").addEventListener("click", () => { if(xyPicking) xyPickCancel(); else setTool("select"); });
$("fitAll").addEventListener("click", fitItems);
$("zoomIn").addEventListener("click", () => zoomAbout(W/2, H/2, 1)); $("zoomOut").addEventListener("click", () => zoomAbout(W/2, H/2, -1));
function fitItems(){ const pts = items.flatMap(i => i.leader ? [...i.pts, i.leader] : i.pts).concat([...selected.values()].flatMap(f => f.rings.flat()));
  if(!pts.length){ note("Nothing drawn yet"); return; }
  const b = bbox([pts]), p = Math.max(25, Math.max(b[2]-b[0], b[3]-b[1])*0.18); fit([b[0]-p, b[1]-p, b[2]+p, b[3]+p], 20); }

/* ============================ panel: properties + item list ============================ */
const sheet = $("sheet");
const wide = () => window.matchMedia("(min-width: 820px)").matches;
$("grab").addEventListener("click", () => sheet.classList.toggle("open"));
$("sumS").addEventListener("click", () => sheet.classList.add("open"));
function itemMeta(it){
  if(it.type === "pin" && (it.kind || "hole") === "hole") return it.field && (it.field.hz || []).length ? fieldSummary(it) : "No soil log yet";
  if(it.type === "pin" || it.type === "well"){ const [lat, lon] = llOf(it.pts[0]); return (it.type === "well" ? `${it.style.radius || 50}' circle · ` : "") + `${lat.toFixed(6)}, ${lon.toFixed(6)}`; }
  if(closedType(it.type)) return fmtArea(areaFt(it.pts)).replace(/ \(.*/, "") + " · " + fmtFt(lenFt(it.pts, true)) + " around";
  if(it.type === "line") return fmtFt(lenFt(it.pts)) + (it.pts.length > 2 ? ` · ${it.pts.length - 1} segments` : "");
  if(it.type === "dim") return fmtFt(distFt(it.pts[0], it.pts[1]));
  return it.leader ? "with leader arrow" : "label";
}
function renderPanel(){
  const counts = {}; for(const i of items) counts[i.type] = (counts[i.type] || 0) + 1;
  const nHole = items.filter(i => i.type === "pin" && (i.kind || "hole") === "hole").length, nPt = items.filter(i => i.type === "pin").length - nHole, areas = (counts.poly || 0) + (counts.rect || 0);
  const parts = [nHole && `${nHole} test hole${nHole > 1 ? "s" : ""}`, nPt && `${nPt} point${nPt > 1 ? "s" : ""}`, areas && `${areas} area${areas > 1 ? "s" : ""}`, counts.line && `${counts.line} line${counts.line > 1 ? "s" : ""}`,
    counts.dim && `${counts.dim} dimension${counts.dim > 1 ? "s" : ""}`, counts.text && `${counts.text} label${counts.text > 1 ? "s" : ""}`].filter(Boolean);
  { const bt = $("brandT"), n = jobName(meta); if(bt.textContent !== n){ bt.textContent = n; bt.title = n; } }   // the job's name at the top, not the app's (user, 2026-12-04)
  $("sumT").textContent = parts.length ? parts.slice(0, 3).join(" · ") : curMode() === "map" ? "Nothing drawn yet" : jobName(meta);
  $("sumS").textContent = [meta.address || meta.parcel || "", selected.size ? "subject parcel set" : ""].filter(Boolean).join(" · ") || (parts.length ? (parts.length > 3 ? parts.slice(3).join(" · ") : "Tap an item to edit it") : (curMode() === "map" ? "Import a soil report or start drawing" : "No test holes yet"));
  { const P = $("props"); if(P.parentNode !== $("more")) $("more").prepend(P); }   // the settings box may sit inside the list (tablets/phones) — take it out before the list is rebuilt
  const L = $("ilist"); L.textContent = "";
  if(!items.length){ L.innerHTML = `<p class="empty">${curMode() === "map" ? "Import a soil report to drop its test holes on the map, or pick a tool above and draw." : (document.body.classList.contains("office") ? "No test holes yet. On <b>Create Map</b>, use <b>Add pin</b> (type Test hole), or <b>Import report</b>. Holes shot in the field on a phone show up here." : "Tap <b>Add test hole</b> at each test hole, <b>Add observation</b> for anything else you see on the site, or <b>Add private pin</b> for a note just for you (it never shows on the soil map).")}</p>`; }
  const groups = [["pin", "Test holes and points"], ["well", "Wells"], ["area", "Soil areas"], ["line", "Lines"], ["dim", "Dimensions"], ["text", "Labels"]];
  for(const [g, title] of groups){
    const list = items.filter(i => g === "area" ? closedType(i.type) : i.type === g); if(!list.length) continue;
    if(g === "pin"){ const isH = i => (i.kind || "hole") === "hole" && !i.priv; list.sort((a, b) => isH(b) - isH(a)); }   // test holes always first (user, 2026-12-04); the rest keep their order
    const h = document.createElement("h4"); h.textContent = title; L.append(h);
    for(const it of list){
      const row = document.createElement("div"); row.className = "irow" + (it.id === selId ? " sel" : ""); row.tabIndex = 0; row.setAttribute("role", "button");
      row.innerHTML = `<span class="sw" style="background:${esc(it.style.color)}${it.type === "pin" && it.style.shape !== "square" ? ";border-radius:50%" : ""}"></span><div class="t"><b>${esc(it.label || TYPE_NAME[it.type])}</b><span class="meta">${esc(itemMeta(it))}</span></div>`;
      const z = document.createElement("button"); z.type = "button"; z.innerHTML = ICON_ZOOM; z.title = "Zoom to"; z.setAttribute("aria-label", "Zoom to " + (it.label || TYPE_NAME[it.type]));
      z.addEventListener("click", ev => { ev.stopPropagation(); zoomTo(it); });
      const x = document.createElement("button"); x.type = "button"; x.innerHTML = ICON_TRASH; x.title = "Delete"; x.className = "del"; x.setAttribute("aria-label", "Delete " + (it.label || TYPE_NAME[it.type]));
      x.addEventListener("click", ev => { ev.stopPropagation(); deleteItem(it.id); });
      /* test holes (user, 2026-12-04): a soil-report button beside Zoom and Delete opens the hole's report for editing */
      const rp = it.type === "pin" && (it.kind || "hole") === "hole" && !it.priv ? document.createElement("button") : null;
      if(rp){ rp.type = "button"; rp.innerHTML = ICON_REPORT; rp.title = "Soil report"; rp.className = "rep"; rp.setAttribute("aria-label", "Open the soil report for " + (it.label || "test hole"));
        rp.addEventListener("click", ev => { ev.stopPropagation(); if(typeof openLog === "function") openLog(it.id); }); }
      const pick = () => { selId = it.id; propsOpenFor = it.id; selVtx = -1; if(tool !== "select") setTool("select"); renderPanel(); schedule(); const [sx, sy] = S(it.pts[0], ext(), resAt(view.z)); if(sx < 0 || sy < 0 || sx > W || sy > H) zoomTo(it); };
      row.addEventListener("click", pick); row.addEventListener("keydown", ev => { if(ev.key === "Enter" || ev.key === " "){ ev.preventDefault(); pick(); } });
      if(rp) row.append(rp); row.append(z, x); L.append(row); } }
  if(selected.size){ const h = document.createElement("h4"); h.textContent = "Subject parcel"; L.append(h);
    for(const f of selected.values()){ const row = document.createElement("div"); row.className = "irow";
      row.innerHTML = `<span class="sw" style="background:transparent;border:2px solid ${SUBJECT}"></span><div class="t"><b>${esc(f.a.LocalParcelID || "Parcel")}</b><span class="meta">${esc([clean(f.a.SitusAddressAll), f.a.LandArea != null ? Number(f.a.LandArea).toFixed(2) + " ac (auditor)" : ""].filter(Boolean).join(" · "))}</span></div>`;
      const z = document.createElement("button"); z.type = "button"; z.innerHTML = ICON_ZOOM; z.title = "Zoom to parcel"; z.setAttribute("aria-label", "Zoom to parcel"); z.addEventListener("click", ev => { ev.stopPropagation(); fitParcels([f]); });
      const x = document.createElement("button"); x.type = "button"; x.innerHTML = ICON_TRASH; x.className = "del"; x.title = "Remove subject parcel"; x.setAttribute("aria-label", "Remove subject parcel"); x.addEventListener("click", ev => { ev.stopPropagation(); const b = snap(); selected.delete(f.id); commit(b); });
      row.append(z, x); L.append(row); } }
  { const n = trashList().length; if(n){ const tb = document.createElement("button"); tb.type = "button"; tb.className = "trashbtn"; tb.innerHTML = ICON_TRASH + `<span>Trash (${n})</span>`;
      tb.setAttribute("aria-label", `Trash: ${n} deleted item${n > 1 ? "s" : ""}`); tb.addEventListener("click", openTrash); L.append(tb); } }
  renderProps(); positionProps(); modePanelHook();
}
/* tablets and phones (user, 2026-12-04): an item's settings open inside the list, right under the item you picked, instead of a box over the map */
const propsInline = () => !document.body.classList.contains("office");
let propsInlineAt = null;
function positionProps(){
  const box = $("props"); if(box.hidden){ propsInlineAt = null; return; }
  if(propsInline()){ box.style.removeProperty("--pt");
    const row = $("ilist").querySelector(".irow.sel");
    if(row && row.nextSibling !== box){ const a = document.activeElement, keep = a && box.contains(a) ? {el: a, s: a.selectionStart, e: a.selectionEnd} : null;
      row.after(box); if(keep){ keep.el.focus({preventScroll: true}); try { keep.el.setSelectionRange(keep.s, keep.e); } catch(e){} } }
    else if(!row && box.parentNode !== $("more")) $("more").prepend(box);
    if(propsInlineAt !== propsFor){ propsInlineAt = propsFor; requestAnimationFrame(() => { const m = $("more"), r = (row || box).getBoundingClientRect(), mr = m.getBoundingClientRect(), b = box.getBoundingClientRect();
      if(r.top < mr.top || b.bottom > mr.bottom) m.scrollTop += Math.min(r.top - mr.top - 6, b.bottom - mr.bottom + 6) > 0 ? Math.min(r.top - mr.top - 6, b.bottom - mr.bottom + 6) : r.top - mr.top - 6; }); }
    return; }
  if(!wide()){ box.style.removeProperty("--pt"); return; }
  const row = $("ilist").querySelector(".irow.sel"), more = $("more").getBoundingClientRect();
  const h = box.offsetHeight, minTop = 12, maxTop = innerHeight - h - 12;
  let anchor = 96;
  if(row){ const r = row.getBoundingClientRect(); if(r.bottom > more.top && r.top < more.bottom) anchor = r.top + r.height/2; }
  const top = Math.max(minTop, Math.min(maxTop, anchor - 28));
  box.style.setProperty("--pt", top + "px");
  box.style.setProperty("--ay", Math.max(10, Math.min(h - 26, anchor - top - 8)) + "px");
}
$("more").addEventListener("scroll", () => { if(!propsInline()) positionProps(); });
addEventListener("resize", positionProps);
function zoomTo(it){ const pts = it.leader ? [...it.pts, it.leader] : it.pts, b = bbox([pts]), p = Math.max(30, Math.max(b[2]-b[0], b[3]-b[1])*0.4); fit([b[0]-p, b[1]-p, b[2]+p, b[3]+p], 20); }
let propsFor = null;
/* the style box opens only when asked for (user, 2026-12-03): tapping the item in the side list, or on the map in Create Map — never just because
   it was added (the new item is still selected). In Evaluate a tap on a pin opens its soil report instead. */
let propsOpenFor = null;
function renderPropsLive(){ const it = items.find(i => i.id === selId); if(!it) return;
  const m = $("props").querySelector("[data-live]"); if(m) m.textContent = liveText(it);
  if(it.type === "pin" || it.type === "well"){ const [lat, lon] = llOf(it.pts[0]); const a = $("pLat"), b = $("pLon"); if(a && document.activeElement !== a) a.value = lat.toFixed(6); if(b && document.activeElement !== b) b.value = lon.toFixed(6); } }
function liveText(it){
  if(it.type === "pin" || it.type === "well") return "";   // no northing / easting shown (user, 2026-12-04)
  if(closedType(it.type)) return `${fmtArea(areaFt(it.pts))} · perimeter ${fmtFt(lenFt(it.pts, true))}`;
  if(it.type === "line"){ const cr = isFilledLine(it) ? closingRing(it) : null;
    return `Length ${fmtFt(lenFt(it.pts))}` + (it.pts.length > 2 ? ` (${it.pts.length - 1} segments)` : "") + (cr ? ` · filled area ${fmtArea(areaFt(cr.ring))}` : ""); }
  if(it.type === "dim") return `Measured ${fmtFt(distFt(it.pts[0], it.pts[1]))}`;
  return "";
}
let propsLock = false;   // set while a typed/slider change is being saved, so the panel isn't rebuilt under the next click
function renderProps(){
  const box = $("props"), it = items.find(i => i.id === selId);
  if(propsLock && it && propsFor === it.id && !box.hidden){ renderPropsLive(); return; }
  if(!it || propsOpenFor !== it.id){ box.hidden = true; box.textContent = ""; propsFor = null; return; }
  box.hidden = false; propsFor = it.id;
  const st = it.style, closed = closedType(it.type), lineish = it.type === "line" || closed || it.type === "dim";
  const sw = PRESETS.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${c.toLowerCase() === (st.color||"").toLowerCase()}"></button>`).join("");
  const radios = (name, opts, val) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? "checked" : ""}>${l}</label>`).join("")}</div>`;
  const kv = (label, ctrl, id) => `<div class="kv"${id ? ` id="${id}"` : ""}><span>${label}</span>${ctrl}</div>`;
  const rng = sliderHTML;
  const labPh = it.type === "pin" || it.type === "well" ? "Label" : it.type === "dim" ? "Measured length" : closed ? "Name / map unit" : "Name";
  let h = `<div class="ph"><span class="tn">${TYPE_NAME[it.type]}</span>` +
    (it.type === "text" ? `<span style="flex:1"></span>` : `<input class="inp" data-k="label" value="${esc(it.label)}" placeholder="${labPh}" aria-label="${labPh}" autocomplete="off">`) +
    `<button type="button" data-act="zoom" title="Zoom to" aria-label="Zoom to">${ICON_ZOOM}</button><button type="button" data-act="del" class="del" title="Delete" aria-label="Delete">${ICON_TRASH}</button></div>`;
  if(it.type === "text") h += `<textarea class="inp" data-k="label" rows="2" aria-label="Text">${esc(it.label)}</textarea>`;
  h += `<div class="swatches">${sw}<input type="color" data-k="color" value="${esc(st.color)}" aria-label="Custom color"></div>`;
  if(it.type === "pin"){
    const [lat, lon] = llOf(it.pts[0]);
    h += kv("Lat / Lon", `<div class="ll"><input class="inp" id="pLat" inputmode="decimal" value="${lat.toFixed(6)}" aria-label="Latitude"><input class="inp" id="pLon" inputmode="decimal" value="${lon.toFixed(6)}" aria-label="Longitude"></div>`);
    h += kv("Symbol", radios("pShape", SHAPE_OPTS, st.shape || "circle"));
    h += kv("Type", radios("pKind", [["hole","Test hole"],["other","Other point"]], it.kind || "hole"));
    h += kv(LBL.symbolSize, rng('data-k="size"', 4, 16, 1, st.size || 8, LBL.symbolSize));
  }
  if(it.type === "well"){
    const [lat, lon] = llOf(it.pts[0]);
    h += kv("Lat / Lon", `<div class="ll"><input class="inp" id="pLat" inputmode="decimal" value="${lat.toFixed(6)}" aria-label="Latitude"><input class="inp" id="pLon" inputmode="decimal" value="${lon.toFixed(6)}" aria-label="Longitude"></div>`);
    h += kv(LBL.circleRadius, `<div class="lg"><label class="chk"><input type="checkbox" id="pCircleOn" ${st.circle === false ? "" : "checked"} aria-label="Show the circle"></label>` +
      rng('data-k="radius"', 5, 300, 5, st.radius || 50, LBL.circleRadius).replace('</div>', '<span class="u">ft</span></div>') + `</div>`, "rRadius");
    h += kv(LBL.lineType, radios("pDash", LINE_OPTS.slice(0, 3), st.dash || "dash"), "rCircType");
    h += kv(LBL.lineSize, rng('data-k="width"', 0.8, 8, 0.2, st.width || 1.6, LBL.lineSize), "rCircSize");
    h += kv(LBL.symbolSize, rng('data-k="size"', 4, 16, 1, st.size || 8, LBL.symbolSize));
  }
  if(lineish){ if(it.type !== "dim") h += kv(LBL.lineType, radios("pDash", LINE_OPTS, st.dash || "solid"));
    h += kv(LBL.lineSize, rng('data-k="width"', 0.8, 8, 0.2, st.width || 2, LBL.lineSize)); }
  const fillRow = () => kv(LBL.fillType, radios("pFill", FILL_OPTS, st.fill || "none")) +
    kv(LBL.fillPct, rng('data-k="alpha"', 0.05, 0.6, 0.05, st.alpha ?? .2, "Fill strength"), "rFillPct");
  if(it.type === "line"){
    const cr = closingRing(it);
    if(cr){ h += fillRow(); h += `<p class="hint">Fill closes along the edge of ${esc(cr.partner.label || cr.partner.legend || TYPE_NAME[cr.partner.type].toLowerCase())}.</p>`; }
    else h += `<p class="hint">To fill, start and end the line on another shape's edge.</p>`;
  }
  if(closed) h += fillRow();
  const chks = [];
  if(it.type === "line") chks.push(`<label class="chk"><input type="checkbox" data-b="showTotal" ${it.showTotal ? "checked" : ""}> Total length</label>`);
  if(it.type === "text"){
    h += kv(LBL.textSize, rng('data-k="size"', 9, 36, 1, st.size || 15, LBL.textSize));
    chks.push(`<label class="chk"><input type="checkbox" data-s="halo" ${st.halo !== false ? "checked" : ""}> Halo</label>`);
    chks.push(`<label class="chk"><input type="checkbox" data-b="leaderOn" ${it.leader ? "checked" : ""}> Leader arrow</label>`);
  } else h += kv(LBL.textSize, rng('data-n="labelSize"', 8, 30, 1, it.labelSize || (closed ? 15 : 13), LBL.textSize), "rTextSize");
  if(chks.length) h += kv("Show", `<div class="chks">${chks.join("")}</div>`);
  if(it.type !== "text" && it.type !== "dim") h += kv("Legend entry", `<div class="lg"><label class="chk"><input type="checkbox" id="pLegOn" ${it.noLegend ? "" : "checked"} aria-label="Show in legend"></label>` +
    `<input class="inp" data-k="legend" value="${esc(it.legend || "")}" placeholder="${esc(LEGEND_DEF(it))}" aria-label="Legend name" autocomplete="off" ${it.noLegend ? "disabled" : ""}></div>`, "rLegend");
  if(it.type === "line" || closedType(it.type)){
    const list = LIB.filter(s => s.group === "line");
    h += kv("Style", `<div class="ll"><select class="inp" id="pStyle" aria-label="Style"><option value="">${it.styleId && libGet(it.styleId) ? "—" : "Custom"}</option>${list.map(s => `<option value="${s.id}" ${it.styleId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select><button type="button" class="btn alt sm" id="pSaveStyle">Save as style</button></div>`); }
  { const lt = liveText(it); if(lt) h += `<p class="ro" data-live>${esc(lt)}</p>`; }
  /* the test hole's soil report opens from the report button on its row in the list (user, 2026-12-04) — no Soil log line here */
  if(selVtx >= 0 && (it.type === "line" || it.type === "poly")) h += `<button class="btn alt sm" type="button" data-act="delvtx">Remove selected point</button>`;
  box.innerHTML = h;
  // fade whatever doesn't apply right now
  const fades = () => {
    // Fill % only once there's a fill, Text size only once there's text: hidden till then, not just faded (user, 2026-12-04)
    const f = $("rFillPct"); if(f) f.hidden = (st.fill || "none") === "none";
    const t = $("rTextSize"); if(t) t.hidden = it.type !== "dim" && !(it.label || "").trim() && !it.showTotal;
    if(it.type === "well"){ const off = st.circle === false; for(const id of ["rCircType", "rCircSize"]) $(id).classList.toggle("off", off);
      $("rRadius").classList.toggle("off", off); }
    const l = $("rLegend"); if(l){ l.classList.toggle("off", !!it.noLegend); l.querySelector("[data-k=legend]").disabled = !!it.noLegend; } };
  fades();
  // slider ⇄ number box
  wireSliders(box);
  // wiring
  let before = null; const begin = () => { if(!before) before = snap(); }, end = () => { if(before){ commit(before); before = null; } };
  const upd = fn => { begin(); fn(); rememberStyle(it); schedule(); renderPropsLive(); };
  box.querySelectorAll(".swatches button").forEach(b => b.addEventListener("click", () => { before = snap(); st.color = b.dataset.c; rememberStyle(it); end(); }));
  box.querySelectorAll("[data-k]").forEach(el => {
    const k = el.dataset.k, isStyle = !["label", "legend"].includes(k);
    el.addEventListener("input", () => { begin(); if(isStyle) st[k] = el.type === "range" ? parseFloat(el.value) : el.value; else it[k] = el.value; if(isStyle) rememberStyle(it); schedule();
      if(k === "label") fades();
      if(k === "label" || k === "legend"){ const row = $("ilist").querySelector(".irow.sel b"); if(row) row.textContent = it.label || TYPE_NAME[it.type]; } });
    el.addEventListener("change", () => { if(k === "color"){ end(); renderPanel(); return; } propsLock = true; try { end(); } finally { propsLock = false; } }); });
  box.querySelectorAll("[data-n]").forEach(el => { el.addEventListener("input", () => { begin(); it[el.dataset.n] = parseFloat(el.value); schedule(); }); el.addEventListener("change", () => { propsLock = true; try { end(); } finally { propsLock = false; } }); });
  box.querySelectorAll("[data-s]").forEach(el => el.addEventListener("change", () => { before = snap(); st[el.dataset.s] = el.checked; rememberStyle(it); end(); }));
  box.querySelectorAll("[data-b]").forEach(el => el.addEventListener("change", () => { before = snap(); const k = el.dataset.b;
    if(k === "leaderOn"){ if(el.checked){ const r = resAt(view.z); it.leader = [it.pts[0][0] - 60*r, it.pts[0][1] - 50*r]; } else it.leader = null; } else it[k] = el.checked; end();  fades(); }));
  const radio = (name, fn) => box.querySelectorAll(`input[name=${name}]`).forEach(el => el.addEventListener("change", () => { before = snap(); fn(el.value); rememberStyle(it); end();  fades(); }));
  radio("pShape", v => st.shape = v); radio("pDash", v => st.dash = v);
  radio("pFill", v => { st.fill = v; if(it.type === "line"){ const cr = closingRing(it); it.fillWith = cr && v !== "none" ? cr.partner.id : null; } });
  radio("pKind", v => { it.kind = v; if(v === "other"){ st.color = "#0a84ff"; } });
  const ll = () => { const a = parseFloat($("pLat").value), b = parseFloat($("pLon").value);
    if(isFinite(a) && isFinite(b) && Math.abs(a) <= 85 && Math.abs(b) <= 180){ before = snap(); it.pts[0] = toMerc(b < 0 || b > 60 ? -Math.abs(b) : b, a); end(); } };
  if($("pLat")){ $("pLat").addEventListener("change", ll); $("pLon").addEventListener("change", ll); }
  if($("pStyle")) $("pStyle").addEventListener("change", () => { const s = libGet($("pStyle").value); if(!s) return; before = snap(); applyStyleToItem(it, s); activeStyle.polyline = activeStyle.rect = s.id; saveActive(); end(); });
  if($("pCircleOn")) $("pCircleOn").addEventListener("change", () => { before = snap(); st.circle = $("pCircleOn").checked; rememberStyle(it); end(); fades(); });
  if($("pLegOn")) $("pLegOn").addEventListener("change", () => { before = snap(); it.noLegend = !$("pLegOn").checked; end(); fades(); });
  if($("pSaveStyle")) $("pSaveStyle").addEventListener("click", () => saveItemAsStyle(it));
  box.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => {
    const a = b.dataset.act;
    if(a === "zoom") zoomTo(it);
    else if(a === "del") deleteItem(it.id);
    else if(a === "delvtx") deleteVertex();
    else if(a === "log") openLog(it.id);
    else if(a === "dup"){ const bf = snap(), r = resAt(view.z), c = JSON.parse(JSON.stringify(it)); c.id = nextId++; c.pts = c.pts.map(p => [p[0] + 24*r, p[1] - 24*r]); if(c.leader) c.leader = [c.leader[0] + 24*r, c.leader[1] - 24*r];
      if(c.type === "pin"){ c.label = nextHoleLabel(); delete c.field; delete c.gps; } items.push(c); selId = c.id; commit(bf); } }));
}

/* ============================ dialogs: coordinates, text, details ============================ */
let pinDraft = {label: "", kind: "hole", style: null};
const bumpLabel = s => { const m = /^(.*?)(\d+)(\D*)$/.exec(s || ""); return m ? m[1] + (+m[2] + 1) + m[3] : nextHoleLabel(); };
let xyStyle = null;
function xySync(){
  $("xySw").innerHTML = PRESETS.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${c.toLowerCase() === xyStyle.color.toLowerCase()}"></button>`).join("") + `<input type="color" id="xyCol" value="${xyStyle.color}" aria-label="Custom color">`;
  $("xyShape").innerHTML = SHAPE_OPTS.map(([v, l]) => `<label><input type="radio" name="xyShape" value="${v}" ${xyStyle.shape === v ? "checked" : ""}>${l}</label>`).join("");
  $("xySw").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { xyStyle.color = b.dataset.c; xySync(); }));
  $("xyCol").addEventListener("input", () => { xyStyle.color = $("xyCol").value; });
  $("xyShape").querySelectorAll("input").forEach(el => el.addEventListener("change", () => { xyStyle.shape = el.value; }));
  $("xySize").innerHTML = sliderHTML('data-x="size"', 4, 16, 1, xyStyle.size || 8, LBL.symbolSize); wireSliders($("xySize"));
  $("xySize").querySelector("input[type=range]").addEventListener("input", ev => { xyStyle.size = parseFloat(ev.target.value); });
}
let xyLib = null;
function openXY(lib){
  xyLib = lib || null;
  xyStyle = xyLib ? {...styleFor("pin"), ...libStyleProps(xyLib)} : {...styleFor("pin")};
  $("xyT").textContent = xyLib ? `Add pin — ${xyLib.name}` : "Add pin";
  $("xyLabel").value = nextHoleLabel(xyLib && xyLib.prefix != null ? xyLib.prefix : holePrefix()); $("xyLat").value = $("xyLon").value = ""; $("xyErr").textContent = ""; marker = null; schedule();
  document.querySelector(`input[name=xyKind][value=${xyLib && xyLib.kind === "other" ? "other" : "hole"}]`).checked = true; xySync();
  $("xyDlg").hidden = false; setTimeout(() => $("xyLabel").select(), 30); }
const xyKind = () => document.querySelector("input[name=xyKind]:checked").value;
for(const el of document.querySelectorAll("input[name=xyKind]")) el.addEventListener("change", () => {
  const lab = $("xyLabel").value.trim();
  if(el.value === "other"){ if(xyStyle.color === styleFor("pin").color) xyStyle.color = "#0a84ff"; if(/^TH \d+$/.test(lab)) $("xyLabel").value = ""; }
  else { if(xyStyle.color === "#0a84ff") xyStyle.color = styleFor("pin").color; if(!lab) $("xyLabel").value = nextHoleLabel(); }
  xySync(); });
function keepPinStyle(){ if(!xyLib && xyKind() === "hole"){ styleMem.pin = {...styleFor("pin"), color: xyStyle.color, shape: xyStyle.shape}; try { localStorage.setItem(KEY + "-style2", JSON.stringify(styleMem)); } catch(e){} } }
$("xyCancel").addEventListener("click", () => { $("xyDlg").hidden = true; marker = null; schedule(); });
/* one coordinate pair pasted into either box fills both */
for(const id of ["xyLat", "xyLon"]) $(id).addEventListener("input", () => { const v = $(id).value, f = coordPairs(v);
  if(f.length){ $("xyLat").value = f[0].lat.toFixed(6); $("xyLon").value = f[0].lon.toFixed(6); xyShowPoint(); } });
for(const id of ["xyLat", "xyLon"]) $(id).addEventListener("change", xyShowPoint);
function xyRead(){
  const la = $("xyLat").value.trim(), lo = $("xyLon").value.trim();
  if(!la && !lo) return null;
  const f = coordPairs(`${la} ${lo}`); if(f.length) return {lat: f[0].lat, lon: f[0].lon};
  let lat = parseFloat(la), lon = parseFloat(lo);
  if(!isFinite(lat) || !isFinite(lon)) throw new Error("Enter both latitude and longitude as numbers, e.g. 40.547323 and -81.075887.");
  if(lon > 0) lon = -lon;
  if(lat < 38 || lat > 42.5 || lon < -85 || lon > -80) throw new Error("Those coordinates aren't in Ohio — check the numbers.");
  return {lat, lon};
}
function xyShowPoint(){ try { const c = xyRead(); marker = c ? toMerc(c.lon, c.lat) : null; } catch(e){ marker = null; } schedule(); }
$("xyPick").addEventListener("click", () => { $("xyDlg").hidden = true; xyPicking = true; setTool("pin"); });
let xyPicking = false;
function xyPicked(p){
  const [lon, lat] = toLL(p[0], p[1]); xyPicking = false; setTool("select");
  $("xyLat").value = lat.toFixed(6); $("xyLon").value = lon.toFixed(6); $("xyErr").textContent = "";
  $("xyForm").requestSubmit(); }   // place the pin right where you clicked; the box doesn't come back
function xyPickCancel(){ xyPicking = false; setTool("select"); $("xyDlg").hidden = false; }
$("xyForm").addEventListener("submit", ev => { ev.preventDefault();
  let c; try { c = xyRead(); } catch(e){ $("xyErr").textContent = e.message; return; }
  if(!c){ $("xyErr").textContent = "Enter the latitude and longitude, or use “Or choose location”."; return; }
  keepPinStyle();
  const before = snap(), it = addPin(toMerc(c.lon, c.lat), $("xyLabel").value.trim() || (xyKind() === "hole" ? nextHoleLabel() : "Point"), xyKind(), {color: xyStyle.color, shape: xyStyle.shape, size: xyStyle.size || 8}); rememberStyle(it);
  selId = it.id; commit(before); marker = null;
  $("xyDlg").hidden = true; const [sx, sy] = S(it.pts[0], ext(), resAt(view.z));
  if(sx < 0 || sy < 0 || sx > W || sy > H || view.z < 17){ view = {cx: it.pts[0][0], cy: it.pts[0][1], z: Math.max(view.z, 18.5)}; changed(); }
  note(`${it.label} placed at ${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`); });
let textAt = null;
function openText(it, p){ textAt = p; $("txtIn").value = ""; $("txtLeader").checked = false; $("txtDlg").hidden = false; setTimeout(() => $("txtIn").focus(), 30); }
$("txtCancel").addEventListener("click", () => $("txtDlg").hidden = true);
$("txtForm").addEventListener("submit", ev => { ev.preventDefault(); const s = $("txtIn").value.replace(/\s+$/, ""); if(!s){ $("txtDlg").hidden = true; return; }
  const before = snap(), r = resAt(view.z), lead = $("txtLeader").checked;
  const it = {id: nextId++, type: "text", pts: [lead ? [textAt[0] + 50*r, textAt[1] + 45*r] : textAt], leader: lead ? textAt : null, style: {...styleFor("text")}, label: s};
  items.push(it); selId = it.id; commit(before); $("txtDlg").hidden = true; setTool("select"); });
$("txtIn").addEventListener("keydown", ev => { if(ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) $("txtForm").requestSubmit(); });
function subjectChanged(f){
  if(ppOn) return;   // finding the parcels for a new job: Use parcel fills everything in at once
  const a = f.a; if(!meta.parcel && a.LocalParcelID) meta.parcel = a.LocalParcelID;
  if(!meta.address && clean(a.SitusAddressAll)){ const sp = situsParts(a.SitusAddressAll); meta.address = sp.street; if(!meta.address2 && sp.line2) meta.address2 = sp.line2; }
  if(!meta.county && a.County) meta.county = titleCase(a.County);
  if(!meta.township){ const t = twpOf(f); if(t) meta.township = titleCase(t); }
}
function renderSelected(){ touched(); }

/* file menu */
function closeMenu(){ $("fileMenu").hidden = true; }
function openFileMenu(ev){ ev.stopPropagation(); const m = $("fileMenu"); if(!m.hidden){ closeMenu(); return; }
  m.hidden = false; m.style.maxHeight = ""; const b = ev.currentTarget.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, b.right - mw)) + "px";
  const above = b.top - 14, below = innerHeight - b.bottom - 14;   // short screens (phone on its side): fit the menu and let it scroll
  if(mh <= above) m.style.top = (b.top - mh - 6) + "px"; else if(mh <= below) m.style.top = (b.bottom + 6) + "px";
  else if(below >= above){ m.style.top = (b.bottom + 6) + "px"; m.style.maxHeight = below + "px"; } else { m.style.top = "8px"; m.style.maxHeight = (b.top - 14) + "px"; } m.querySelector("button").focus(); }
$("fileBtn").addEventListener("click", openFileMenu);
document.addEventListener("click", ev => { if(!$("fileMenu").contains(ev.target)) closeMenu(); });
$("fileMenu").addEventListener("click", ev => { const a = ev.target.dataset && ev.target.dataset.act; if(!a) return; closeMenu();
  if(a === "new"){ jobsSaveCurrent().then(() => { startBlankJob(); openJob(true); }); }   // the old job stays in My jobs
  if(a === "jobs") openJobs();
  if(a === "job") openJob(false);
  if(a === "docs") openDocs(); if(a === "rename") openRename();
  if(a === "contacts") openContacts();
  if(a === "offline") saveOffline();
  if(a === "import") $("importFile").click();
  if(a === "styles") openLibrary();
  if(a === "form") formPDF();
  if(a === "report") fullReport();
  if(a === "settings") openSettings();
  if(a === "simgps") simSet(!simGps);
  if(a === "install" && window.__installApp) window.__installApp(); });
function fileBase(){ const s = [meta.client, meta.address || meta.parcel].filter(Boolean).join(" ") || "soil-map"; return s.replace(/[^A-Za-z0-9 _.-]+/g, "").trim().replace(/\s+/g, "_").slice(0, 60) || "soil-map"; }
function save(bytes, name, type){
  const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], {type}));
  const el = document.createElement("a"); el.href = url; el.download = name; document.body.append(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); }

/* layers */
$("layersBtn").addEventListener("click", () => { $("layDlg").hidden = !$("layDlg").hidden; });
$("layClose").addEventListener("click", () => $("layDlg").hidden = true);
$("layDlg").addEventListener("click", ev => { if(ev.target === $("layDlg")) $("layDlg").hidden = true; });
const LAYER_IDS = ["L_parcels","L_roads","L_contours","L_soils","L_townships","L_counties","L_past","L_thsum","T_ppn","T_roads","T_contours","T_soils","cint"];
try { const s = JSON.parse(localStorage.getItem(KEY + "-layers") || "{}");
  for(const k of LAYER_IDS) if(s[k] != null){ if($(k).type === "checkbox") $(k).checked = s[k]; else $(k).value = s[k]; }
  if(s.basemap){ const el = document.querySelector(`input[name=basemap][value=${s.basemap}]`); if(el) el.checked = true; } } catch(e){}
function rememberLayers(){ try { const s = {basemap: basemap()}; for(const k of LAYER_IDS) s[k] = $(k).type === "checkbox" ? $(k).checked : $(k).value; localStorage.setItem(KEY + "-layers", JSON.stringify(s)); } catch(e){} }
for(const k of LAYER_IDS) $(k).addEventListener("change", () => { rememberLayers(); changed(); });
for(const el of document.querySelectorAll("input[name=basemap]")) el.addEventListener("change", () => { rememberLayers(); $("attr").textContent = ATTR[basemap()] || ""; schedule(); });
$("attr").textContent = ATTR[basemap()] || "";

/* pressing or letting go of Shift updates the drawing guide without moving the mouse */
for(const evn of ["keydown", "keyup"]) addEventListener(evn, ev => { if(ev.key !== "Shift" || !draft || !lastHover) return;
  hover = pointAt(lastHover.p[0], lastHover.p[1], {shiftKey: ev.type === "keydown", altKey: lastHover.alt, pointerType: "mouse"}); scheduleItems(); });

/* ---- soil label → full description (user, 2026-12-04): tap a soil symbol on the map and a box in the middle of the screen describes the map
   unit from the USDA soil survey (SSURGO via Soil Data Access): name, slope, drainage, hydric, flooding, ponding, water table, bedrock,
   hydrologic group, the septic tank absorption field rating and why, and the soils (components) that make it up ---- */
function soilLabelAt(px, py){ if(!$("L_soils").checked || !$("T_soils").checked || view.z < LMIN.soils) return null;
  const e = ext(), r = resAt(view.z); let best = null, bd = 1e9; ctx.save(); ctx.font = "700 12.5px Figtree, system-ui, sans-serif";
  for(const s of store.soils.values()){ if(!s.sym || !s.vlab || !vis(s.bb, e)) continue;   // where its label is drawn right now
    const sx = (s.vlab[0]-e[0])/r, sy = (e[3]-s.vlab[1])/r, hw = ctx.measureText(s.sym).width/2 + 12, dx = Math.abs(px - sx), dy = Math.abs(py - sy);
    if(dx <= hw && dy <= 16){ const d = dx + dy; if(d < bd){ bd = d; best = s; } } }
  ctx.restore(); return best; }
const soilInfoCache = new Map();
const cmIn = v => v == null || v === "" ? null : Math.round(+v/2.54);
async function soilInfoFetch(s){ if(soilInfoCache.has(s.id)) return soilInfoCache.get(s.id);
  const [lon, lat] = toLL(s.lab[0], s.lab[1]), MK = `SELECT mukey FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('point(${lon.toFixed(6)} ${lat.toFixed(6)})')`;
  const q = async sql => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
    try { const r = await fetch(SDA, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({query: sql, format: "JSON+COLUMNNAME"}), signal: ac.signal});
      if(!r.ok) throw new Error("Soil survey answered " + r.status); const j = await r.json(), T = j.Table || [], h = T[0] || [];
      return T.slice(1).map(row => Object.fromEntries(h.map((k, i) => [k, row[i]]))); } finally { clearTimeout(t); } };
  const [mu, comps, sep, why] = await Promise.all([
    q(`SELECT M.mukey, M.musym, M.muname, A.slopegraddcp, A.drclassdcd, A.hydclprs, A.hydgrpdcd, A.flodfreqdcd, A.pondfreqprs, A.wtdepannmin, A.brockdepmin, L.areaname FROM mapunit M LEFT JOIN muaggatt A ON A.mukey = M.mukey LEFT JOIN legend L ON L.lkey = M.lkey WHERE M.mukey IN (${MK})`),
    q(`SELECT C.compname, C.comppct_r, C.majcompflag, C.slope_l, C.slope_h, C.taxclname, C.drainagecl, C.hydricrating, C.geomdesc, (SELECT TOP 1 pmgroupname FROM copmgrp G WHERE G.cokey = C.cokey AND G.rvindicator = 'Yes') AS pm, (SELECT TOP 1 CONCAT(reskind, '|', resdept_r) FROM corestrictions R WHERE R.cokey = C.cokey ORDER BY resdept_r) AS restr FROM component C WHERE C.mukey IN (${MK}) ORDER BY C.comppct_r DESC`),
    q(`SELECT C.compname, C.comppct_r, I.interphrc FROM component C INNER JOIN cointerp I ON I.cokey = C.cokey WHERE C.mukey IN (${MK}) AND C.majcompflag = 'Yes' AND I.mrulename = 'ENG - Septic Tank Absorption Fields' AND I.ruledepth = 0 ORDER BY C.comppct_r DESC`),
    q(`SELECT C.compname, I.interphrc, I.interphr FROM component C INNER JOIN cointerp I ON I.cokey = C.cokey WHERE C.mukey IN (${MK}) AND C.majcompflag = 'Yes' AND I.mrulename = 'ENG - Septic Tank Absorption Fields' AND I.ruledepth <> 0 AND I.interphr > 0 ORDER BY I.interphr DESC`)]);
  const out = {mu: mu[0] || null, comps, sep, why}; soilInfoCache.set(s.id, out); return out; }
function soilInfoHTML(s, d){ const m = d && d.mu, rows = [], row = (k, v) => { if(v != null && v !== "") rows.push(`<div class="sir"><span>${k}</span><b>${esc(String(v))}</b></div>`); };
  const majors = d ? d.comps.filter(c => String(c.majcompflag || "").trim() === "Yes") : [], c0 = majors[0];
  if(c0 && c0.slope_l != null && c0.slope_h != null) row("Slope", `${c0.slope_l}–${c0.slope_h}%`); else if(m && m.slopegraddcp != null) row("Slope", `about ${m.slopegraddcp}%`);
  row("Drainage", m ? m.drclassdcd : s.drain);
  row("Hydric", m && m.hydclprs != null ? (+m.hydclprs === 0 ? "No hydric soils" : `${m.hydclprs}% hydric soils`) : s.hydric ? s.hydric : null);
  if(m){ row("Flooding", m.flodfreqdcd); row("Ponding", m.pondfreqprs != null ? (+m.pondfreqprs === 0 ? "None" : `${m.pondfreqprs}% of the unit`) : null);
    const wt = cmIn(m.wtdepannmin); row("Water table (shallowest)", wt == null ? "Below 80 in." : `${wt} in.`);
    const br = cmIn(m.brockdepmin); row("Depth to bedrock", br == null ? "Below 80 in." : `${br} in.`);
    row("Hydrologic group", m.hydgrpdcd); }
  if(c0 && c0.restr){ const [k, dep] = String(c0.restr).split("|"); if(k && k.trim()) row("Restrictive layer", `${k.trim()}${dep ? ` at ${cmIn(dep)} in.` : ""}`); }
  if(c0){ row("Landform", c0.geomdesc); row("Parent material", c0.pm); }
  let h = `<div class="sihead"><b class="sisym">${esc(s.sym || "?")}</b><div><h3 id="siT">${esc((m && m.muname) || s.name || "Unnamed map unit")}</h3><span>${esc((m && m.areaname) || "")}</span></div><button type="button" class="six" id="siX" aria-label="Close">✕</button></div>`;
  if(!d) h += `<p class="hint">Getting the full description from the soil survey…</p>`;
  h += `<div class="sirows">${rows.join("")}</div>`;
  if(d && d.sep.length){ const sp = d.sep[0], why = [...new Set(d.why.filter(w => w.compname === sp.compname).map(w => w.interphrc))].slice(0, 4);
    h += `<div class="sisep ${/very/i.test(sp.interphrc) ? "bad" : /somewhat/i.test(sp.interphrc) ? "mid" : /not limited/i.test(sp.interphrc) ? "ok" : ""}"><span>Septic tank absorption fields</span><b>${esc(sp.interphrc)}</b>${why.length ? `<em>${esc(why.join(" · "))}</em>` : ""}</div>`; }
  if(d && d.comps.length){ const c0 = d.comps[0];   // compact (user, 2026-12-04: no scrolling): the soils on one line, the main one's class under it
    h += `<div class="sicomp"><span>Made of</span><b>${d.comps.map(c => esc(c.compname) + (c.comppct_r != null ? " " + esc(c.comppct_r) + "%" : "") + (c.hydricrating === "Yes" ? " (hydric)" : "")).join(" · ")}</b>${c0.taxclname ? `<em>${esc(c0.compname)}: ${esc(c0.taxclname)}</em>` : ""}</div>`; }
  h += `<p class="sisrc">USDA NRCS Soil Survey (SSURGO)</p>`;
  return h; }
let soilInfoFor = null;
async function openSoilInfo(s){ soilInfoFor = s.id; soilInfoAt = Date.now(); const box = $("siBody"); box.innerHTML = soilInfoHTML(s, soilInfoCache.get(s.id) || null); $("soilDlg").hidden = false;
  try { const d = await soilInfoFetch(s); if(soilInfoFor === s.id && !$("soilDlg").hidden) box.innerHTML = soilInfoHTML(s, d); }
  catch(e){ if(soilInfoFor === s.id){ const p = box.querySelector(".hint"); if(p) p.textContent = "Couldn't reach the soil survey for the full description" + (navigator.onLine ? " — try again in a moment." : " (no signal)."); } } }
function closeSoilInfo(){ $("soilDlg").hidden = true; soilInfoFor = null; }
let soilInfoAt = 0;
$("soilDlg").addEventListener("click", ev => { if(ev.target.closest("#siX") || (ev.target === $("soilDlg") && Date.now() - soilInfoAt > 450)) closeSoilInfo(); });
addEventListener("keydown", ev => { if(ev.key === "Escape" && !$("soilDlg").hidden) closeSoilInfo(); });
/* Evaluate with the soil survey on (user, 2026-12-04): a very small tag beside the layers button always says which soil you're standing in */
let soilHereKey = "";
function soilHere(){ const tag = $("soilHere"); if(!tag) return;
  const on = curMode() === "evaluate" && $("L_soils").checked && typeof me !== "undefined" && me && me.x != null;
  let s = null; if(on) for(const u of store.soils.values()) if(me.x >= u.bb[0] && me.x <= u.bb[2] && me.y >= u.bb[1] && me.y <= u.bb[3] && pip(u.rings, me.x, me.y)){ s = u; break; }
  const txt = !on ? "" : s ? `In ${s.name || s.sym || "an unnamed map unit"}${s.drain ? ` (${String(s.drain).toLowerCase()})` : ""}` : view.z >= LMIN.soils ? "Soil here: loading…" : "Soil here: zoom in";   // "In <name> (<drainage>)", bigger (user, 2026-12-04)
  const lb = $("layersBtn").getBoundingClientRect(), key = txt + "|" + Math.round(lb.top) + "|" + Math.round(lb.left);
  if(key === soilHereKey) return; soilHereKey = key;
  tag.hidden = !txt; if(!txt) return; tag.textContent = txt; tag.title = s ? [s.name, s.drain, s.hydric && "Hydric: " + String(s.hydric).toLowerCase()].filter(Boolean).join(" · ") : "";
  soilHerePlace(); }
/* beside the Layers button, never reaching under the side panel (user, 2026-12-04: long soil names were covered on upright tablets) */
function soilHerePlace(){ const tag = $("soilHere"), lb = $("layersBtn").getBoundingClientRect(); if(!tag || tag.hidden) return;
  const left = (typeof mapCoverLeft === "function" ? mapCoverLeft() : 0) + 8; tag.style.maxWidth = Math.max(160, Math.min(460, lb.left - 6 - left)) + "px";
  tag.style.top = Math.round(lb.top + (lb.height - tag.offsetHeight)/2) + "px"; tag.style.right = Math.round(innerWidth - lb.left + 6) + "px"; }
$("L_soils").addEventListener("change", () => { if(!$("L_soils").checked) closeSoilInfo(); });

/* Polyline / Rectangle start in the last style you used (either tool, menu or side panel); the top style if you haven't picked one yet */
function startDrawing(t){
  const last = libGet(activeStyle.polyline) ? activeStyle.polyline : libGet(activeStyle.rect) ? activeStyle.rect : null;
  const id = last || (LIB.find(s => s.group === "line") || {}).id || null;
  activeStyle.polyline = activeStyle.rect = id; saveActive(); setTool(t);
}

/* cursor tip follows the mouse over the map */
mapEl.addEventListener("pointermove", ev => { const was = mouseMode; mouseMode = ev.pointerType === "mouse"; tipXY = [ev.clientX, ev.clientY]; updateTip();
  if(was !== mouseMode) updateDrawbar(); });
mapEl.addEventListener("pointerleave", () => { tipXY = null; updateTip(); });
