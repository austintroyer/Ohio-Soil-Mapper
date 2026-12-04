/* ============================ field soil evaluation: GPS test holes, soil log, ODH form PDF ============================ */
/* FD = learned defaults (src/field-defaults.json, inlined by assemble.py). Everything auto-filled is a suggestion (shown in ochre) until edited. */
const TEX_CODES = ["sil","sicl","l","cl","sic","scl","sl","c","si","fsl","ls","s","sc","cosl","vfsl","fs","cos","lfs","vfs","lcos","lvfs"];
const TEX_NAME = {cos:"Coarse sand",s:"Sand",fs:"Fine sand",vfs:"Very fine sand",lcos:"Loamy coarse sand",ls:"Loamy sand",lfs:"Loamy fine sand",lvfs:"Loamy very fine sand",cosl:"Coarse sandy loam",sl:"Sandy loam",fsl:"Fine sandy loam",vfsl:"Very fine sandy loam",l:"Loam",sil:"Silt loam",si:"Silt",scl:"Sandy clay loam",cl:"Clay loam",sicl:"Silty clay loam",sc:"Sandy clay",sic:"Silty clay",c:"Clay"};
const HZ_NAMES = ["A","Ap","E","BE","Bt1","Bt2","Bt3","Btg","Bx","Btx","BC","C","Cd","R"];
const GRADES = [["0","0 structureless"],["1","1 weak"],["2","2 moderate"],["3","3 strong"]];
const SIZES = [["vf","very fine"],["f","fine"],["m","medium"],["co","coarse"],["vc","very coarse"],["tn","thin"],["tk","thick"]];
const TYPES = [["gr","granular"],["sbk","subangular blocky"],["abk","angular blocky"],["pl","platy"],["pr","prismatic"],["m","massive"],["sg","single grain"]];
const CONS = [["l","loose"],["vfr","very friable"],["fr","friable"],["fi","firm"],["vfi","very firm"],["efi","extremely firm"]];
const LANDFORMS = ["Upland","Terrace","Flood Plain","Lake Plain","Beach Ridge"], POSITIONS = ["Depression","Flat","Knoll","Crest","Hillslope","Footslope"], SHAPES = ["Convex","Concave","Linear","Complex"];
const CONC_PICKS = ["10YR 5/6","10YR 5/8","7.5YR 5/6","7.5YR 4/6","10YR 4/6"], DEPL_PICKS = ["10YR 6/2","10YR 6/1","2.5Y 6/2","2.5Y 6/1","10YR 5/2"];
const LIMS = [["pswt","Perched Seasonal Water Table"],["awt","Apparent Water Table"],["hpm","Highly Permeable Material"],["bedrock","Bedrock"],["restrictive","Restrictive Layer"]];
const HZ_FIELDS = ["hz","top","bot","matrix","conc","depl","tex","clay","frag","grade","size","type","cons","other"];

/* ---- evaluator profile (on this device) ---- */
const PROFILE_KEY = KEY + "-evaluator";
const profile = (() => { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}"); } catch(e){ return {}; } })();
if(profile.notFound === "60" || profile.notFound === "bottom") profile.notFound = "depth";
function saveProfile(){ try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch(e){} }

/* ---- helpers ---- */
const hzClass = name => { const h = String(name || "").replace(/\d/g, "").replace(/'/g, "");
  if(/^A[pb]?$/.test(h)) return "A"; if(["AB","BA","BE","E"].includes(h)) return "BE"; if(/x/.test(h)) return "Bx";
  if(h === "Btg" || h === "Bg") return "Btg"; if(h === "BC" || h === "BCt") return "BC"; if(/^Bt?/.test(h) && h[0] === "B") return "Bt"; if(h[0] === "C") return "C"; return ""; };
const chromaOf = c => { const m = /\/(\d+)\s*$/.exec(c || ""); return m ? +m[1] : null; };
const numOr = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };
const holes = () => items.filter(i => i.type === "pin" && (i.kind || "hole") === "hole");
function newField(){ return {date: new Date().toLocaleDateString("en-US", {month: "numeric", day: "numeric", year: "2-digit"}), method: "auger", landuse: "", landform: "Upland", position: "", slope: "", shape: "", hz: [], lim: {}, remarks: "", sug: ["date", "landform"]}; }
function fieldOf(it){ if(!it.field) it.field = newField(); const f = it.field; f.hz = f.hz || []; f.lim = f.lim || {}; return f; }
const isSug = (z, k) => (z.sug || []).includes(k);
const unSug = (z, k) => { if(z.sug) z.sug = z.sug.filter(x => x !== k); };

const classAt = (f, i) => { const z = f.hz[i]; return (z && z.hz && hzClass(z.hz)) || (i === 0 ? "A" : "Bt"); };
function defaultsFor(name, cls){ const d = FD.horizonDefaults[cls || hzClass(name)]; if(!d) return null;
  return {tex: d.texture || "", clay: d.clay != null ? String(Math.round(d.clay)) : "", grade: d.grade != null ? String(d.grade) : "", size: d.size || "", type: d.type || "", cons: d.consistence || "", thick: d.typicalThickness || 10}; }
function clayFor(tex){ const c = FD.clayByTexture[tex]; return c ? String(c.default) : ""; }
function applyDefaults(z, keepTyped){   // fill blanks (and earlier suggestions) from the horizon type's defaults
  const d = defaultsFor(z.hz); if(!d) return;
  z.sug = z.sug || [];
  for(const k of ["tex","clay","grade","size","type","cons"]){ if(keepTyped && z[k] && !isSug(z, k)) continue; z[k] = d[k]; if(!z.sug.includes(k)) z.sug.push(k); }
  if(z.tex && isSug(z, "clay")) z.clay = clayFor(z.tex) || z.clay;
}
function countyName(it){
  if(meta.county) return titleCase(meta.county);
  const p = it && it.pts[0]; if(!p) return "";
  for(const c of store.counties.values()) if(p[0] >= c.bb[0] && p[0] <= c.bb[2] && p[1] >= c.bb[1] && p[1] <= c.bb[3] && pip(c.rings, p[0], p[1])) return titleCase(c.a.name || "");
  return "";
}
function countyProfile(it){ const c = countyName(it), cp = FD.countyStartingProfiles[c];
  return cp ? {name: c, rows: cp.startingProfile, conf: cp.confidence} : {name: "", rows: FD.statewideStartingProfile, conf: "statewide"}; }

/* ---- limiting conditions: suggestions from the horizons ---- */
function notFoundText(f){   // "not found" = n/a, or > the deepest depth reached in this hole (dig to 48" -> ">48")
  const deep = Math.max(-Infinity, ...f.hz.map(z => numOr(String(z.bot).replace("+", ""))).filter(v => v != null));
  if((profile.notFound || "depth") === "na") return "n/a";
  return isFinite(deep) ? ">" + deep : ""; }
function autoLim(f, k){
  const hs = f.hz;
  if(k === "pswt"){ for(const z of hs){ const c = chromaOf(z.matrix);
      if(z.depl || (c != null && c <= 2 && /^[BC]/.test(z.hz || ""))) return {v: String(numOr(z.top) ?? ""), note: z.depl ? "" : "low-chroma matrix"}; } }
  if(k === "restrictive"){ for(const z of hs){ const h = z.hz || "", t = (z.type || "").toLowerCase(), cons = (z.cons || "").toLowerCase(), g = numOr(z.grade);
      let note = "";
      if(/x/.test(h) && (/pr|pl/.test(t) || ["fi","fr-fi","vfi"].includes(cons))) note = "fragipan";
      else if(/^[BC]/.test(h) && /pl/.test(t)) note = "dense till (platy)";
      else if(["vfi","efi"].includes(cons)) note = "very firm";
      else if(g === 0 && t === "m") note = "massive";
      else if(g != null && g <= 1 && /co/.test(z.size || "") && cons === "fi" && ["sicl","sic","c","cl"].includes(z.tex)) note = "dense clay, weak coarse structure";
      if(note) return {v: String(numOr(z.top) ?? ""), note}; }
    const last = hs[hs.length - 1]; if(last && /refusal/i.test(last.other || "")) return {v: String(numOr(last.bot) ?? ""), note: "auger refusal"}; }
  if(k === "bedrock"){ const r = hs.find(z => /^R/.test(z.hz || "") || /bedrock/i.test(z.other || "")); if(r) return {v: String(numOr(r.top) ?? ""), note: ""}; }
  return {v: notFoundText(f), note: ""};
}
/* a limiting condition left blank fills in as N/A, or as > the deepest depth of the profile — Settings → Preferences (user, 2026-12-04) */
const LIMBLANK_KEY = KEY + "-limblank";
const limBlankPref = () => { try { return localStorage.getItem(LIMBLANK_KEY) === "deep" ? "deep" : "na"; } catch(e){ return "na"; } };
const limDefault = f => { if(limBlankPref() === "deep"){ const d = hzDeep(f); if(d != null) return ">" + d; } return "N/A"; };
const limOf = (f, k) => { const l = f.lim[k] || {};   // what the evaluator picked; "__deep" = > the depth of this hole; left blank = the preference above
  let v = l.v ?? ""; if(v === "__deep"){ const d = hzDeep(f); v = d != null ? ">" + d : ""; }
  const blank = v === ""; if(blank) v = limDefault(f);
  return {v, note: l.note || "", set: true, blank, present: !blank && numOr(v) != null && !/^[>n]/i.test(v)}; };
function checks(f){
  const out = [];
  f.hz.forEach((z, i) => { const c = FD.clayByTexture[z.tex], cl = numOr(z.clay);
    if(c && cl != null && (cl < c.usdaRange[0] - 2 || cl > c.usdaRange[1] + 2)) out.push(`${z.hz || "Row " + (i+1)}: ${cl}% clay is outside the usual range for ${TEX_NAME[z.tex] || z.tex} (${c.usdaRange[0]}–${c.usdaRange[1]}%).`);
    if(i > 0){ const pb = numOr(f.hz[i-1].bot), t = numOr(z.top); if(pb != null && t != null && pb !== t) out.push(`${z.hz || "Row " + (i+1)} starts at ${t}" but the horizon above ends at ${pb}".`); }
    const t = numOr(z.top), b = numOr(z.bot); if(t != null && b != null && b <= t) out.push(`${z.hz || "Row " + (i+1)}: bottom depth must be below the top.`); });
  for(const [k, name] of LIMS){ const l = limOf(f, k); if(l.present && numOr(l.v) == null) out.push(`${name} is checked — enter the depth where you found it.`); }
  return out;
}

/* ---- GPS test hole: placed at the first fix (or right away if My location is already on) ---- */
let gps = null;
function gpsStart(onFix = gpsPlace){
  if(!navigator.geolocation){ note("Location isn't available in this browser"); return; }
  if(gps) return;
  if(typeof me !== "undefined" && me && me.lat != null){ onFix({lat: me.lat, lon: me.lon, acc: me.acc}); return; }
  gps = {cancelled: false}; const g = gps;
  const t = setTimeout(() => { if(gps === g){ $("gpsbar").hidden = false; $("gpsT").textContent = "Getting location…"; $("gpsS").textContent = ""; } }, 300);
  navigator.geolocation.getCurrentPosition(p => { clearTimeout(t); if(g.cancelled) return; gpsStop();
      onFix({lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 0}); },
    err => { clearTimeout(t); if(g.cancelled) return; gpsStop(); note(err.code === 1 ? "Location permission was denied — allow it in your browser settings" : "Couldn't get your location"); },
    {enableHighAccuracy: true, maximumAge: 5000, timeout: 20000});
}
function gpsStop(){ if(gps) gps.cancelled = true; gps = null; $("gpsbar").hidden = true; }
/* next test hole name: keeps counting from the names used so far (TH 3 → TH 4, "Hole-7" → "Hole-8"), else TH 1, TH 2… */
function nextHoleName(){ const hs = holes(), last = hs.length ? String(hs[hs.length - 1].label || "") : "", m = /^(.*?)(\d+)\s*$/.exec(last);
  if(!m) return nextHoleLabel();
  const pre = m[1], low = pre.trim().toLowerCase(); let n = 0;
  for(const h of hs){ const k = /^(.*?)(\d+)\s*$/.exec(String(h.label || "")); if(k && k[1].trim().toLowerCase() === low) n = Math.max(n, +k[2]); }
  return pre + (n + 1); }
/* Add test hole (user, 2026-12-03 night): no keyboard — the next name is picked in a list you can scroll for another number; tapping the box
   brings the keyboard up (the box then sits near the top so the keyboard never covers it) */
function askHoleName(){ if(reportLocked()){ lockedNote(); return; } const d = $("hnDlg"), inp = $("hnIn"), nx = nextHoleName(); inp.value = nx;
  const m = /^(.*?)(\d+)\s*$/.exec(nx), used = new Set(holes().map(h => String(h.label || "").trim().toLowerCase())), L = $("hnList"); L.textContent = "";
  if(m){ const n = +m[2];
    for(let i = Math.max(1, n - 5); i <= n + 20; i++){ const name = m[1] + i, b = document.createElement("button"); b.type = "button"; b.textContent = name; b.dataset.n = name;
      const isUsed = used.has(name.toLowerCase()); b.disabled = isUsed; if(isUsed) b.title = "Already used"; b.classList.toggle("on", name === nx); b.setAttribute("aria-pressed", String(name === nx)); L.append(b); } }
  L.hidden = !m; whereReset("hnW"); whereSync("hnW"); d.hidden = false; inp.blur();
  requestAnimationFrame(() => { const on = L.querySelector(".on"); if(on) L.scrollTop = on.offsetTop - L.clientHeight/2 + on.offsetHeight/2; });
  if(!matchMedia("(pointer: coarse)").matches) setTimeout(() => { inp.focus(); inp.select(); }, 30); }   // computers: type straight away
/* the on-screen keyboard (user, 2026-12-03 night): Add test hole / Add observation boxes stay centred, and only move up to the top of the
   visible area when the keyboard opens and would cover them */
if(window.visualViewport){ const vv = window.visualViewport, kb = () => { const up = innerHeight - vv.height > 120;
    document.body.classList.toggle("kbd", up); document.body.style.setProperty("--kbt", Math.max(0, Math.round(vv.offsetTop)) + "px"); };
  vv.addEventListener("resize", kb); vv.addEventListener("scroll", kb); }
$("hnList").addEventListener("click", ev => { const b = ev.target.closest("button[data-n]"); if(!b || b.disabled) return; $("hnIn").value = b.dataset.n;
  for(const x of $("hnList").querySelectorAll("button")){ x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); } });
$("hnIn").addEventListener("input", () => { const v = $("hnIn").value.trim().toLowerCase(); for(const x of $("hnList").querySelectorAll("button")){ const on = x.dataset.n.toLowerCase() === v; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); } });
/* Create Map (user, 2026-12-04): a test hole or observation goes where you pick on the map, or at coordinates you type */
function whereMode(id){ const r = document.querySelector(`input[name="${id}M"]:checked`); return r ? r.value : "map"; }
/* Evaluate (user, 2026-12-04): an observation goes at your GPS spot (Drop pin here) or where you tap (Choose pin location, with a crosshair);
   test holes always go at the GPS spot there. Create Map: on the map or at coordinates. */
function whereReset(id){ const ev = curMode() !== "map", v = ev ? "gps" : "map", r = document.querySelector(`input[name="${id}M"][value="${v}"]`); if(r) r.checked = true; }
function whereSync(id){ const box = $(id); if(!box) return; const ev = curMode() !== "map";
  box.hidden = ev && id === "hnW";
  box.querySelector(".w-gps").hidden = !ev; box.querySelector(".w-xy").hidden = ev; box.querySelector(".w-maplbl").textContent = ev ? "Choose pin location" : "On the map";
  if(ev && whereMode(id) === "xy" || !ev && whereMode(id) === "gps") whereReset(id);
  const xy = whereMode(id) === "xy"; box.querySelector(".wxy").hidden = !xy; $(id + "Err").textContent = "";
  $(id + "Hint").textContent = ev ? (whereMode(id) === "map" ? "After you tap a choice, tap the map where it goes." : "") : xy ? "Decimal degrees or degrees minutes seconds — no minus sign needed, it's always west in Ohio." : "After you tap " + (id === "hnW" ? "Add test hole" : "a choice") + ", tap the map where it goes.";
  if(id === "hnW") $("hnAdd").textContent = "Add test hole"; }
function whereXY(id){ const la = $(id + "Lat").value.trim(), lo = $(id + "Lon").value.trim();
  if(!la || !lo){ $(id + "Err").textContent = !la ? "Put in the latitude." : "Put in the longitude."; $(id + (!la ? "Lat" : "Lon")).focus(); return null; }
  try { const {lat, lon} = parseLatLon(la + ", " + lo); return {lat, lon}; } catch(e){ $(id + "Err").textContent = e.message; $(id + "Lat").focus(); return null; } }
for(const id of ["hnW", "opW"]){ $(id).addEventListener("change", ev => { if(ev.target.type !== "radio") return; whereSync(id); if(whereMode(id) === "xy") setTimeout(() => $(id + "Lat").focus(), 30); });
  $(id + "Lat").addEventListener("input", () => { const v = $(id + "Lat").value, m = /^\s*(-?[\d.\s°'"NSns]+?)\s*[,;]\s*(-?[\d.\s°'"EWew]+)\s*$/.exec(v);   // a pasted "lat, lon" splits itself
    if(m && !$(id + "Lon").value.trim()){ $(id + "Lat").value = m[1].trim(); $(id + "Lon").value = m[2].trim(); } $(id + "Err").textContent = ""; });
  $(id + "Lon").addEventListener("input", () => { $(id + "Err").textContent = ""; });
  $(id + "Lat").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); $(id + "Lon").focus(); } }); }
function hnAdd(){ const name = $("hnIn").value.trim() || nextHoleName();
  if(curMode() === "map" && whereMode("hnW") === "xy"){ const c = whereXY("hnW"); if(!c) return; $("hnDlg").hidden = true; gpsPlace({lat: c.lat, lon: c.lon, acc: 0}, name, true); return; }
  $("hnDlg").hidden = true;
  if(curMode() === "map"){ startPlace(name, p => { const [lon, lat] = toLL(p[0], p[1]); gpsPlace({lat, lon, acc: 0}, name, true); }); return; }   // Create Map: tap the map
  gpsStart(fix => gpsPlace(fix, name)); }
$("hnAdd").addEventListener("click", hnAdd);
$("hnX").addEventListener("click", () => { $("hnDlg").hidden = true; });
$("hnIn").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); hnAdd(); } else if(ev.key === "Escape") $("hnDlg").hidden = true; });
function gpsPlace(fix, name, tapped){
  const before = snap(), p = toMerc(fix.lon, fix.lat), it = addPin(p, name || nextHoleName(), "hole");
  if(!tapped) it.gps = {acc: Math.round(fix.acc*3.28)}; fieldOf(it);
  selId = it.id; selVtx = -1; if(tool !== "select") setTool("select");
  { const [sx, sy] = S(p, ext(), resAt(view.z)); if(view.z < 17 || sx < 40 || sy < 40 || sx > W - 40 || sy > H - 40){ view.cx = p[0]; view.cy = p[1]; view.z = Math.max(view.z, 19); } } changed(); commit(before);
  note(tapped ? `${it.label} placed. Drag the pin if it's off.` : `${it.label} placed — GPS ±${it.gps.acc} ft. Drag the pin if it's off.`, 4000); openLog(it.id); }
$("gpsX").addEventListener("click", gpsStop);


/* ---- simulated GPS for testing on a computer: a draggable blue dot that "Test hole here" and "My location" use ---- */
let simGps = (() => { try { return localStorage.getItem(KEY + "-simgps") === "1"; } catch(e){ return false; } })(), simDrag = null;
function simPlace(p){ p = p || [view.cx, view.cy]; const [lat, lon] = llOf(p); me = {x: p[0], y: p[1], acc: 3, lat, lon, fake: true}; schedule(); }
function simSet(on){ simGps = on; try { localStorage.setItem(KEY + "-simgps", on ? "1" : "0"); } catch(e){}
  if(on){ if(watchId !== null){ navigator.geolocation.clearWatch(watchId); watchId = null; } simPlace(); note("Simulated GPS on — drag the blue TEST GPS dot, then tap Add test hole", 5000); }
  else { me = null; follow = false; setLocBtn(); schedule(); note("Simulated GPS off — using the real GPS again"); autoLocate(); }
  $("simItem").textContent = (on ? "✓ " : "") + "Simulate GPS (testing)"; }
$("simItem").textContent = (simGps ? "✓ " : "") + "Simulate GPS (testing)";
if(simGps) setTimeout(() => simPlace(), 0);
const simHit = ev => { if(!simGps || !me || !me.fake) return false; const b = mapEl.getBoundingClientRect(), r = resAt(view.z), e = ext();
  const sx = (me.x - e[0])/r + b.left, sy = (e[3] - me.y)/r + b.top; if(Math.hypot(ev.clientX - sx, ev.clientY - sy) >= (ev.pointerType === "mouse" ? 16 : 26)) return false;
  return !hitTest(ev.clientX - b.left, ev.clientY - b.top, 10); };   // a test hole or other point under the dot wins the tap
document.addEventListener("pointerdown", ev => { if(!mapEl.contains(ev.target) || ev.button > 0 || !simHit(ev)) return;
  ev.stopImmediatePropagation(); ev.preventDefault(); simDrag = ev.pointerId; try { mapEl.setPointerCapture(ev.pointerId); } catch(e){} mapEl.style.cursor = "grabbing"; }, true);
document.addEventListener("pointermove", ev => {
  if(simDrag === ev.pointerId){ ev.stopImmediatePropagation(); const b = mapEl.getBoundingClientRect(); simPlace(toMap(ev.clientX - b.left, ev.clientY - b.top)); return; }
  if(ev.pointerType === "mouse" && mapEl.contains(ev.target) && !ptrs.size) mapEl.style.cursor = simHit(ev) ? "grab" : ""; }, true);
const simUp = ev => { if(simDrag !== ev.pointerId) return; ev.stopImmediatePropagation(); simDrag = null; mapEl.style.cursor = ""; try { mapEl.releasePointerCapture(ev.pointerId); } catch(e){} };
document.addEventListener("pointerup", simUp, true); document.addEventListener("pointercancel", simUp, true);

/* ---- slope from the USGS 3DEP elevation (plane fit over ~80 ft around the hole) ---- */
async function slopeAt(p){
  const [lat, lon] = llOf(p), z = zoneAt(p), [x, y] = lccFwd(lon, lat, z), R = 40;
  const g = await fetchDEM([x - R, y - R, x + R, y + R], z);
  let n = 0, sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
  for(let j = 0; j < g.h; j++) for(let i = 0; i < g.w; i++){ const v = g.z[j*g.w + i]; if(!isFinite(v)) continue;
    const X = i*g.cell - R, Y = R - j*g.cell; if(X*X + Y*Y > R*R) continue;
    n++; sx += X; sy += Y; sz += v; sxx += X*X; syy += Y*Y; sxy += X*Y; sxz += X*v; syz += Y*v; }
  if(n < 10) throw new Error("No elevation data here");
  const mx = sx/n, my = sy/n, mz = sz/n, cxx = sxx/n - mx*mx, cyy = syy/n - my*my, cxy = sxy/n - mx*my, cxz = sxz/n - mx*mz, cyz = syz/n - my*mz;
  const det = cxx*cyy - cxy*cxy, a = (cxz*cyy - cyz*cxy)/det, b = (cyz*cxx - cxz*cxy)/det;
  return Math.hypot(a, b)*100;
}


/* ---- site details filled in from the map at the hole: parcel/county/township from the statewide layers, slope/shape/position from lidar ---- */
async function terrainAt(p){
  const [lat, lon] = llOf(p), z = zoneAt(p), [x0, y0] = lccFwd(lon, lat, z), R = 50;
  const g = await fetchDEM([x0 - R, y0 - R, x0 + R, y0 + R], z);
  const A = Array.from({length: 6}, () => new Float64Array(7)); let n = 0;   // least squares z = a x² + b y² + c xy + d x + e y + f
  for(let j = 0; j < g.h; j++) for(let i = 0; i < g.w; i++){ const v = g.z[j*g.w + i]; if(!isFinite(v)) continue;
    const X = i*g.cell - R, Y = R - j*g.cell; if(X*X + Y*Y > R*R) continue; n++;
    const row = [X*X, Y*Y, X*Y, X, Y, 1]; for(let r = 0; r < 6; r++){ for(let c = 0; c < 6; c++) A[r][c] += row[r]*row[c]; A[r][6] += row[r]*v; } }
  if(n < 30) throw new Error("No elevation data here");
  for(let c = 0; c < 6; c++){ let piv = c; for(let r = c + 1; r < 6; r++) if(Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r; [A[c], A[piv]] = [A[piv], A[c]];
    for(let r = 0; r < 6; r++) if(r !== c){ const m = A[r][c]/A[c][c]; for(let k = c; k < 7; k++) A[r][k] -= m*A[c][k]; } }
  const [a, b, c, d, e] = [0, 1, 2, 3, 4].map(k => A[k][6]/A[k][k]);
  const slope = Math.hypot(d, e)*100, g0 = Math.hypot(d, e) || 1, ux = -d/g0, uy = -e/g0, wx = -uy, wy = ux;
  const kp = 2*(a*ux*ux + b*uy*uy + c*ux*uy), kc = 2*(a*wx*wx + b*wy*wy + c*wx*wy), T = 0.0004;   // 1/ft; 0.0004 ≈ 4% change in slope over 100 ft
  const cls = k => k > T ? "Concave" : k < -T ? "Convex" : "Linear", sp = cls(kp), sc = cls(kc);
  const shape = sp === "Linear" && sc === "Linear" ? "Linear" : sp !== "Linear" && sc !== "Linear" && sp !== sc ? "Complex" : sp !== "Linear" ? sp : sc;
  let position = "Hillslope";
  if(slope < 2) position = kp + kc < -2*T ? (kp < -T && kc < -T ? "Knoll" : "Crest") : kp + kc > 2*T ? "Depression" : "Flat";
  else if(slope < 5 && kp < -T && kc < -T) position = "Knoll";
  else if(kp > T && slope < 8) position = "Footslope";
  return {slope, shape, position};
}
const atPoint = (lat, lon, fields) => ({geometry: `${lon},${lat}`, geometryType: "esriGeometryPoint", inSR: 4326, spatialRel: "esriSpatialRelIntersects", outFields: fields, returnGeometry: "false"});
async function autoSite(it){
  const f = fieldOf(it); f.sug = f.sug || []; meta._auto = meta._auto || {};
  const free = k => !f[k] || f.sug.includes(k), setF = (k, v) => { if(v == null || v === "" || !free(k)) return; f[k] = v; if(!f.sug.includes(k)) f.sug.push(k); };
  const freeM = k => (!meta[k] || meta._auto[k]) && !(meta._pf && meta._pf[k]), setM = (k, v) => { if(!v || !freeM(k)) return; meta[k] = v; meta._auto[k] = true; };
  const [lat, lon] = llOf(it.pts[0]);
  f.autoBusy = true; if(logId === it.id) renderLogSafe();
  const jobs = [
    (async () => { const r = await terrainAt(it.pts[0]); setF("slope", r.slope < 1 ? "0-1" : String(Math.round(r.slope))); setF("shape", r.shape); setF("position", r.position); })(),
    (async () => { const {rows, near} = await searchPoint(lat, lon); const a = rows[0]; if(!a || near) return;
      setM("parcel", a.LocalParcelID); setM("county", a.County ? titleCase(a.County) : "");
      if(!selected.size){ const before = {...meta}; await pick(a, false); for(const k of ["parcel","county","township","address"]) if(meta[k] && meta[k] !== before[k]) meta._auto[k] = true; } })(),
    (async () => { const j = await post(COUNTY, atPoint(lat, lon, "name")); const a = ((j.features || [])[0] || {}).attributes; if(a && a.name) setM("county", titleCase(a.name)); })(),
    (async () => { const j = await post(TWP, atPoint(lat, lon, "twp_name")); const a = ((j.features || [])[0] || {}).attributes; if(a && a.twp_name) setM("township", titleCase(a.twp_name)); })()];
  const res = await Promise.allSettled(jobs);
  f.autoBusy = false; f.autoAt = Date.now();
  if(res.every(r => r.status === "rejected")) note(navigator.onLine === false ? "No signal — county, parcel and slope will fill in when you're back online (Fill in again from the map)" : "Couldn't reach the map services to fill in the site details", 5000);
  else if(res[0].status === "rejected") note("Couldn't read the elevation here — enter slope and shape by hand", 4000);
  touched(); if(logId === it.id) renderLogSafe();
}

/* ---- job: what can't be filled in from the map, entered before the site visit ---- */
const JOB_F = [["address","Property address"],["address2","City, state ZIP"],["client","Applicant name"],["appAddr","Applicant address"],["appAddr2","City, state ZIP"],["appPhone","Applicant phone"]];
function confirmM(k){ if(meta._auto) delete meta._auto[k]; if(meta._pf) delete meta._pf[k]; }
function openJob(isNew, msg){
  const office = document.body.classList.contains("office");
  ppPhone = false;   // phones: Job info is back on screen — finding the parcel on the map is over
  const jS = k => meta._auto && meta._auto[k] ? " sug" : "", inp = (k, extra) => `<input class="inp${jS(k)}" data-j="${k}" value="${esc(meta[k] || "")}" autocomplete="off"${extra || ""}>`;
  $("jobT").textContent = "Job info for soil report";
  /* laid out the way the user drew it (2026-12-03): Property, then Client information; label beside each box */
  const row = (label, inner, aria) => `<label class="fl jr"><span>${label}</span>${inner}</label>`, rowD = (label, inner) => `<div class="fl jr"><span>${label}</span>${inner}</div>`;
  $("jobBody").innerHTML = (msg ? `<p class="hint jobmsg">${esc(msg)}</p>` : "") +
    `<h4 class="jsec">Property</h4>` + row("County", inp("county")) + row("Township", inp("township")) + row("Property address", inp("address")) +
    row("", inp("address2", ' placeholder="(city, state ZIP)" aria-label="Property city, state ZIP"')) + row("Lot #", inp("parcel", ' aria-label="Lot # (parcel #)"')) +
    `<hr class="jdiv"><h4 class="jsec">Client information</h4>` +
    rowD("Applicant name", `<div class="clwrap">${inp("client", ' role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="clDrop"')}${contacts().length ? '<button type="button" class="clopen" data-cl="open" tabindex="-1" aria-label="Show saved clients" title="Saved clients"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' : ""}<div class="cldrop" id="clDrop" role="listbox" hidden></div></div>`) +
    row("Address", inp("appAddr", ' aria-label="Applicant address"')) + row("", inp("appAddr2", ' placeholder="(city, state ZIP)" aria-label="Applicant city, state ZIP"')) +
    row("Phone #", inp("appPhone", ' inputmode="tel" aria-label="Applicant phone"')) +
    `<div class="clsave"><button type="button" class="btn alt sm" data-cl="save">${meta.clientId && ctById(meta.clientId) ? "Update client list" : "Save to client list"}</button></div><hr class="jdiv">`;
  if(reportLocked()){ for(const el of $("jobBody").querySelectorAll('input, [data-cl]')) el.disabled = true;
    $("jobBody").insertAdjacentHTML("afterbegin", `<p class="hint lockmsg">Signed — report ${esc(repName(meta.report))}. These details are on the signed report; Review → Unlock to edit to change them.</p>`); }
  $("jobDone").textContent = jobFlowNew ? "Start evaluating" : "Go to Evaluate"; jobTop();
  $("jobDlg").hidden = false; syncPPBar(); setTimeout(() => { const el = $("jobBody").querySelector(msg ? '[data-j="client"]' : "input"); if(el && (isNew || msg)) el.focus(); }, 30);
}
/* where Job info starts: just under the phone's top bar / the tablet's title + steps, so they always show (user) */
function jobTop(){ if(document.body.classList.contains("office")) return; let top = 0;
  for(const id of ["topBar", "modeBar"]){ const e = $(id); if(!e || getComputedStyle(e).display === "none") continue; const r = e.getBoundingClientRect(); if(r.height) top = Math.max(top, r.bottom); }
  $("jobDlg").style.setProperty("--jtop", top ? Math.round(top + (innerWidth >= 820 ? 8 : 2)) + "px" : ""); }
addEventListener("resize", () => { if(!$("jobDlg").hidden) jobTop(); });
function jobSync(){ if($("jobSame") && $("jobSame").checked){ meta.appAddr = meta.address || ""; meta.appAddr2 = meta.address2 || "";
  for(const k of ["appAddr","appAddr2"]){ const el = $("jobBody").querySelector(`[data-j="${k}"]`); if(el) el.value = meta[k]; } } }
$("jobBody").addEventListener("input", ev => { const k = ev.target.dataset.j; if(k){ meta[k] = ev.target.value; confirmM(k); ev.target.classList.remove("sug"); jobSync(); saveLogSoon(); } });
$("jobBody").addEventListener("change", ev => { if(ev.target.id === "jobSame") jobSync(); if(ev.target.dataset.j === "client") clientTyped(ev.target.value); });
$("jobDone").addEventListener("click", () => { touched(); if(logId) renderLog(); jobFlowNew = false;   // the Job info tab always shows Job info (user): its button moves on
  setMode(document.body.classList.contains("office") ? "map" : "evaluate"); });
$("jobBtn").addEventListener("click", () => openJob(false));


/* ---- "say or type a horizon": soil-vocabulary parser. Whatever is said is kept; the rest comes from the learned defaults ---- */
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
const TEX_WORDS = [["very fine sandy loam","vfsl"],["loamy very fine sand","lvfs"],["silty clay loam","sicl"],["sandy clay loam","scl"],["fine sandy loam","fsl"],["coarse sandy loam","cosl"],
  ["loamy coarse sand","lcos"],["loamy fine sand","lfs"],["very fine sand","vfs"],["silt loam","sil"],["clay loam","cl"],["silty clay","sic"],["sandy clay","sc"],["sandy loam","sl"],["loamy sand","ls"],
  ["coarse sand","cos"],["fine sand","fs"],["loam","l"],["silt","si"],["clay","c"],["sand","s"]];
const TYPE_WORDS = [["subangular blocky","sbk"],["sub angular blocky","sbk"],["angular blocky","abk"],["subangular","sbk"],["blocky","sbk"],["granular","gr"],["platy","pl"],["prismatic","pr"],["prisms","pr"],["single grain","sg"],["massive","m"]];
const CONS_WORDS = [["extremely firm","efi"],["very firm","vfi"],["very friable","vfr"],["friable","fr"],["firm","fi"],["loose","l"]];
const SIZE_WORDS = [["very coarse","vc"],["very fine","vf"],["medium","m"],["coarse","co"],["fine","f"],["thick","tk"],["thin","tn"]];
const NUM_WORDS = {zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12};
function parseHorizon(text){
  const out = {}; let t = " " + String(text || "").toLowerCase().replace(/[“”″]/g, '"').replace(/[,;]+/g, " ") + " ";
  t = t.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, w => NUM_WORDS[w]);
  const take = (re, fn) => { t = t.replace(re, (...m) => { fn(m); return " "; }); };
  // Munsell colours: "10yr 5/4", "10 y r 5 over 4", "2.5y 6 2"
  const cols = [];
  take(/(?:(matrix|depl\w*|gray|grey|gleyed|conc\w*|redox|mottl\w*|iron|orange|red)\s+(?:of\s+|is\s+)?)?(\d+(?:\.\d+)?)\s*(y\s*r|yr|y|r|gy|g|n)\s*(\d+(?:\.\d+)?)\s*(?:\/|over|on|slash|\s)\s*(\d)\b/g,
    m => cols.push({kw: m[1] || "", c: `${m[2]}${m[3].replace(/\s/g, "").toUpperCase()} ${m[4]}/${m[5]}`}));
  for(const {kw, c} of cols){ const k = /^(depl|gray|grey|gley)/.test(kw) ? "depl" : /^(conc|redox|mottl|iron|orange|red)/.test(kw) ? "conc" : /^matrix/.test(kw) ? "matrix" : "";
    if(k && !out[k]) out[k] = c; else if(!out.matrix) out.matrix = c; else if(!out.depl && chromaOf(c) <= 2) out.depl = c; else if(!out.conc) out.conc = c; }
  // depths: 0-9, 0 to 9", 9-14 inches, "to 22"
  take(/(\d+(?:\.\d+)?)\s*(?:"|in(?:ches|ch)?\b)?\s*(?:-|–|to|through|thru)\s*(\d+(?:\.\d+)?\+?)\s*(?:"|in(?:ches|ch)?\b)?/, m => { out.top = m[1]; out.bot = m[2]; });
  if(out.bot == null) take(/\b(?:down )?to (\d+(?:\.\d+)?)\s*(?:"|in(?:ches|ch)?\b)?/, m => { out.bot = m[1]; });
  // clay % and fragments %
  take(/(\d+)\s*(?:%|percent)\s*(?:clay)\b|\bclay\s*(?:is\s*)?(\d+)\s*(?:%|percent)?/, m => { out.clay = m[1] || m[2]; });
  take(/(\d+)\s*(?:%|percent)\s*(?:frag\w*|rock\w*|gravel\w*|coarse frag\w*)|\bfrag\w*\s*(\d+)\s*(?:%|percent)?/, m => { out.frag = m[1] || m[2]; });
  // horizon name (first word): Ap, Bt1, BE, "b t 2" spoken as letters
  t = t.replace(/^\s*((?:[abceortgxpwd]\s){1,3}\d?)\s/, m => " " + m.replace(/\s/g, "") + " ");
  take(/^\s*(o|a|ap|ab|ae|e|eb|be|ba|b|bw\d?|bt\d?|btg\d?|bg\d?|bx\d?|btx\d?|bc|bct|bcx|bcg|c|cd|cg|cr|r)\s/, m => { const n = m[1];
    out.hz = /^(ab|ae|eb|be|ba|bc)/.test(n) ? n.slice(0, 2).toUpperCase() + n.slice(2) : n[0].toUpperCase() + n.slice(1); });
  take(/\bhorizon\s+(\w{1,4})\b/, m => { if(!out.hz) out.hz = m[1][0].toUpperCase() + m[1].slice(1); });
  // texture
  for(const [w, code] of TEX_WORDS){ const re = new RegExp("\\b(?:gravelly |gr)?" + w.replace(/ /g, "\\s+") + "\\b"); if(!out.tex && re.test(t)){ t = t.replace(re, " "); out.tex = code; } }
  if(!out.tex){ const m = t.match(new RegExp("\\b(" + TEX_CODES.join("|") + ")\\b")); if(m && !(m[1] === "c" && out.hz === "C")){ out.tex = m[1]; t = t.replace(m[0], " "); } }
  // structure
  take(/\b(?:structureless|structure less)\b/, () => { out.grade = "0"; });
  take(/\bgrade\s*(\d)\b/, m => { out.grade = m[1]; });
  take(/\b(weak|moderate|moderately|mod|strong|strongly)\b/, m => { out.grade = {weak: "1", moderate: "2", moderately: "2", mod: "2", strong: "3", strongly: "3"}[m[1]]; });
  for(const [w, code] of CONS_WORDS){ const re = new RegExp("\\b" + w.replace(/ /g, "\\s+") + "\\b"); if(!out.cons && re.test(t)){ t = t.replace(re, " "); out.cons = code; } }
  for(const [w, code] of TYPE_WORDS){ const re = new RegExp("\\b" + w.replace(/ /g, "\\s+") + "\\b"); if(re.test(t)){ t = t.replace(re, " "); out.type = out.type ? out.type + "/" + code : code; if(code === "m"){ out.grade = "0"; } } }
  for(const [w, code] of SIZE_WORDS){ const re = new RegExp("\\b" + w.replace(/ /g, "\\s+") + "\\b"); if(!out.size && re.test(t)){ t = t.replace(re, " "); out.size = code; } }
  take(/\b(sbk|abk|gr|pl|pr|sg)\b/g, m => { out.type = out.type ? out.type + "/" + m[1] : m[1]; });
  take(/\b(efi|vfi|vfr|fi|fr)\b/, m => { if(!out.cons) out.cons = m[1]; });
  take(/\b(vf|vc|co|tk|tn)\b/, m => { if(!out.size) out.size = m[1]; });
  if(/\brefusal\b/.test(t)){ out.other = "auger refusal"; t = t.replace(/\b(auger\s+)?refusal\b/, " "); }
  // leftover bare numbers, in the order evaluators write them: % clay, % fragments, grade, then "m" = medium (massive if grade 0)
  const L = [...t.matchAll(/\b(\d+)\b/g)].map(m => +m[1]);
  if(out.clay == null && L.length && L[0] >= 4 && L[0] <= 80) out.clay = String(L.shift());
  if(out.grade == null){ if(L.length >= 2 && L[1] <= 3){ if(out.frag == null) out.frag = String(L[0]); out.grade = String(L[1]); L.splice(0, 2); }
    else if(L.length && L[0] <= 3) out.grade = String(L.shift()); }
  if(out.frag == null && L.length && L[0] <= 90) out.frag = String(L.shift());
  if(/\bm\b/.test(t)){ if(out.grade === "0") out.type = "m"; else if(!out.size) out.size = "m"; }
  return out;
}
function quickHorizon(f, text){
  const p = parseHorizon(text), keys = Object.keys(p); if(!keys.length) return null;
  const last = f.hz[f.hz.length - 1], i = f.hz.length, cp = countyProfile(logHole()), row = cp.rows[i];
  const z = {hz: "", top: "", bot: "", matrix: "", conc: "", depl: "", tex: "", clay: "", frag: "", grade: "", size: "", type: "", cons: "", other: "", sug: []};
  Object.assign(z, p); z.fixed = ["conc","depl"].filter(k => p[k]);
  if(!p.hz) z.hz = "";
  if(p.top == null){ z.top = last ? String(last.bot) : "0"; z.sug.push("top"); }
  const d = defaultsFor(z.hz, z.hz ? null : (i === 0 ? "A" : "Bt"));
  for(const k of ["tex","grade","size","type","cons"]) if(p[k] == null && d && d[k] !== ""){ z[k] = d[k]; z.sug.push(k); }
  if(p.clay == null){ z.clay = clayFor(z.tex) || (d ? d.clay : ""); if(z.clay) z.sug.push("clay"); }
  { const pr = presetsFor(z.hz ? (hzClass(z.hz) || (i === 0 ? "A" : "Bt")) : (i === 0 ? "A" : "Bt")).find(q => q.tex === z.tex && q.grade === String(z.grade));   // same row patterns as the Soil dropdown
    if(pr) for(const k of ["clay","frag","size","type","cons","matrix"]) if(p[k] == null && pr[k] != null && pr[k] !== ""){ z[k] = String(pr[k]); if(!z.sug.includes(k)) z.sug.push(k); } }
  if(z.grade === "0" || z.type === "m"){ z.grade = "0"; z.type = "m"; z.size = ""; z.sug = z.sug.filter(k => k !== "size"); }
  if(p.bot == null){ const t = numOr(z.top); z.bot = t != null ? String(Math.round(t + (d ? d.thick : 10))) : ""; z.sug.push("bot"); }
  return z;
}
function previewText(q, f){ const z = quickHorizon({...f, hz: f.hz.slice()}, q); if(!z) return "Didn't catch a horizon yet — try e.g. \"Bt1 9-18 sicl 30% grade 2 firm 10YR 5/4\"";
  const heard = new Set(Object.keys(parseHorizon(q)));
  return "→ " + [z.hz, `${z.top}–${z.bot}"`, z.tex.toUpperCase(), z.clay && z.clay + "% clay", z.grade !== "" && "grade " + z.grade, z.size, z.type, z.cons, z.matrix, z.depl && "depl " + z.depl, z.conc && "conc " + z.conc]
    .filter(Boolean).join(" · ") + "   (heard: " + ([...heard].join(", ") || "nothing") + "; the rest from your past reports)"; }
function quickAdd(){
  const el = $("hzQuick"), it = logHole(); if(!el || !it) return; const f = fieldOf(it), z = quickHorizon(f, el.value);
  if(!z){ $("qPrev").textContent = "Didn't catch a horizon — try e.g. \"Ap 0-9 sil grade 2\""; return; }
  f.hz.push(z); el.value = ""; logExp = -1; logChanged(true);
  const nq = $("hzQuick"); if(nq) nq.focus();
}
let rec = null;
function micStart(btn){
  if(!SpeechRec) return; if(rec){ rec.stop(); return; }
  rec = new SpeechRec(); rec.lang = "en-US"; rec.interimResults = true; rec.maxAlternatives = 1;
  btn.classList.add("on"); $("qPrev").textContent = "Listening… say e.g. “B t 1, 9 to 18, silty clay loam, grade 2, firm”";
  rec.onresult = ev => { let s = ""; for(const r of ev.results) s += r[0].transcript; const el = $("hzQuick"); el.value = s; $("qPrev").textContent = previewText(s, fieldOf(logHole())); };
  rec.onend = () => { rec = null; const b = $("logBody").querySelector(".mic"); if(b) b.classList.remove("on"); };
  rec.onerror = ev => { $("qPrev").textContent = ev.error === "not-allowed" ? "Microphone permission was denied — use the keyboard's mic instead" : "Didn't hear that — try again or type it"; };
  try { rec.start(); } catch(e){ rec = null; btn.classList.remove("on"); }
}

/* ---- soil log dialog ---- */
let logId = null;
const logHole = () => items.find(i => i.id === logId);
function openLog(id){ if(document.body.classList.contains("office") && curMode() === "map" && typeof openDock === "function"){ dockSkip = null; openDock(id); return; }   // office: the log docks beside the map
  if(reportLocked()){ lockedNote(); if(curMode() !== "finalize") setMode("finalize"); return; } logId = id; logExp = -1; logMode = "quick"; const it = logHole(); if(!it) return; fieldOf(it);
  if(!meta.county){ const c = countyName(it); if(c) meta.county = c; }
  $("logDlg").hidden = false; renderLog(); if(!it.field.autoAt) autoSite(it);
  if(matchMedia("(pointer: coarse)").matches){ const a = document.activeElement; if(a && a.blur && a !== document.body) a.blur(); } }   // the log never opens with the keyboard up (user)
function closeLog(){ closePicker(); $("logDlg").hidden = true; logId = null; touched(); }
let logSave = 0;
const saveLogSoon = () => { clearTimeout(logSave); logSave = setTimeout(() => { touched(); }, 500); };
const chipRow = (key, opts, val, multi) => `<div class="chips" data-chip="${key}"${multi ? ' data-multi="1"' : ""}>` +
  opts.map(([v, l]) => { const on = multi ? String(val || "").toLowerCase().split("/").includes(v.toLowerCase()) : String(val || "").toLowerCase() === v.toLowerCase();
    return `<button type="button" data-v="${esc(v)}" aria-pressed="${on}" title="${esc(l || v)}">${esc(v)}</button>`; }).join("") + `</div>`;
const fld = (label, inner, cls) => /<(button|select|textarea)|type="radio"|<input[\s\S]*<input/.test(inner)   // groups of buttons/radios must not sit inside a <label> (a tap there hits the first one)
  ? `<div class="fl${cls ? " " + cls : ""}"><span>${label}</span>${inner}</div>` : `<label class="fl${cls ? " " + cls : ""}"><span>${label}</span>${inner}</label>`;
const inp = (key, val, ph, extra) => `<input class="inp" data-f="${key}" value="${esc(val ?? "")}" placeholder="${esc(ph || "")}" autocomplete="off" ${extra || ""}>`;
let logExp = -1;                  // which horizon is open for editing (-1 = none)
const logSecs = new Set();        // which folded sections are open
function hzSummary(z){
  const struct = [z.grade, z.size, z.type].filter(v => v !== "" && v != null).join(" ");
  return [`${z.top ?? ""}–${z.bot ?? ""}"`, z.tex ? z.tex.toUpperCase() + (z.clay !== "" && z.clay != null ? " " + z.clay + "%" : "") : "", struct, z.cons, z.matrix,
    z.depl ? "depl " + z.depl : "", z.conc ? "conc " + z.conc : "", z.other].filter(Boolean).join(" · "); }
function cardHTML(z, i){ let h = "";
    const c = cls => isSug(z, cls) ? " sug" : "";
    const dd = FD.horizonDefaults[hzClass(z.hz)], mpicks = (dd && dd.commonMatrixColours || ["10YR 4/3","10YR 5/4","10YR 5/6"]).slice(0, 4);
    h += `<div class="hcard" data-i="${i}"><div class="hhead"><input class="inp hzname${c("hz")}" data-z="hz" value="${esc(z.hz)}" placeholder="Horizon" aria-label="Horizon name" autocomplete="off">` +
      `<input class="inp num${c("top")}" data-z="top" value="${esc(z.top)}" inputmode="decimal" aria-label="Top depth (in.)"><span>–</span><input class="inp num${c("bot")}" data-z="bot" value="${esc(z.bot)}" inputmode="decimal" aria-label="Bottom depth (in.)"><span class="u">in.</span>` +
      `<button type="button" class="x" data-a="delhz" aria-label="Delete horizon ${esc(z.hz)}">${ICON_TRASH}</button><button type="button" class="btn sm" data-a="collapse">Done</button></div>` +
      chipRow("hz", HZ_NAMES.map(v => [v, v]), z.hz) +
      `<div class="grid3">` + fld("Matrix", `<input class="inp${c("matrix")}" data-z="matrix" value="${esc(z.matrix)}" placeholder="10YR 5/4" autocomplete="off">` + chipRow("matrix", mpicks.map(v => [v, v]), z.matrix)) +
      fld("Concentrations", `<input class="inp${c("conc")}" data-z="conc" value="${esc(z.conc)}" placeholder="none" autocomplete="off">` + chipRow("conc", CONC_PICKS.map(v => [v, v]), z.conc)) +
      fld("Depletions", `<input class="inp${c("depl")}" data-z="depl" value="${esc(z.depl)}" placeholder="none" autocomplete="off">` + chipRow("depl", DEPL_PICKS.map(v => [v, v]), z.depl)) + `</div>` +
      fld("Texture", chipRow("tex", TEX_CODES.slice(0, 12).map(v => [v, TEX_NAME[v]]), z.tex, false).replace('class="chips"', `class="chips${c("tex")}"`) +
        (z.tex && !TEX_CODES.slice(0, 12).includes(z.tex) ? `<span class="hint">${esc(z.tex)}</span>` : "") +
        `<select class="inp more" data-z="tex" aria-label="Other texture"><option value="">other…</option>${TEX_CODES.slice(12).map(v => `<option value="${v}"${z.tex === v ? " selected" : ""}>${v} — ${TEX_NAME[v]}</option>`).join("")}</select>`) +
      `<div class="grid2">` + fld("% clay", `<input class="inp num${c("clay")}" data-z="clay" value="${esc(z.clay)}" inputmode="decimal">`) + fld("% fragments", `<input class="inp num${c("frag")}" data-z="frag" value="${esc(z.frag)}" inputmode="decimal">`) + `</div>` +
      fld("Grade", chipRow("grade", GRADES, z.grade).replace('class="chips"', `class="chips${c("grade")}"`)) +
      fld("Size", chipRow("size", SIZES, z.size, true).replace('class="chips"', `class="chips${c("size")}"`)) +
      fld("Type (shape)", chipRow("type", TYPES, z.type, true).replace('class="chips"', `class="chips${c("type")}"`)) +
      fld("Consistence", chipRow("cons", CONS, z.cons).replace('class="chips"', `class="chips${c("cons")}"`)) +
      fld("Other features", `<input class="inp" data-z="other" value="${esc(z.other)}" placeholder="e.g. auger refusal, roots" autocomplete="off">`) + `</div>`;
  return h; }


function presetsFor(cls){ const own = (FD.rowPresets.byHorizon[cls] || []), seen = new Set(own.map(p => p.tex + "|" + p.grade));
  return [...own, ...FD.rowPresets.any.filter(p => !seen.has(p.tex + "|" + p.grade))]; }
function likelyBelow(f, i){   // most likely soils under the horizon above (FD.nextSoil), as "tex|grade"
  const a = f && f.hz[i - 1]; if(!a || !a.tex) return [];
  const N = FD.nextSoil || {byPosition: {}, any: {}}, k = `${a.tex}|${a.grade}`;
  return (N.byPosition[`${Math.min(i, 4)}|${k}`] || N.any[k] || []).slice(0, 3).map(([t, g]) => `${t}|${g}`); }
function presetOptions(cls, cur, blank, f, i){ const short = innerWidth >= 600 && innerWidth < 900, likely = likelyBelow(f, i), base = presetsFor(cls);
  const pick = v => base.find(p => p.tex + "|" + p.grade === v) || {tex: v.split("|")[0], grade: v.split("|")[1]};
  const list = [...likely.map(pick), ...base.filter(p => !likely.includes(p.tex + "|" + p.grade))], own = likely.length || (FD.rowPresets.byHorizon[cls] || []).length;
  let o = `<option value="">${blank ? "+ soil…" : "soil…"}</option>`;
  if(likely.length) o += `<option disabled>── most likely here ──</option>`;
  list.forEach((p, k) => { if(k === own && own) o += `<option disabled>── other soils ──</option>`;
    const v = p.tex + "|" + p.grade; o += `<option value="${v}"${v === cur ? " selected" : ""}>${p.tex.toUpperCase()} · ${short ? "" : "grade "}${p.grade}</option>`; });
  if(cur && !list.some(p => p.tex + "|" + p.grade === cur)) o += `<option value="${cur}" selected>${cur.replace("|", " · grade ").toUpperCase()}</option>`;
  return o; }
function applyPreset(f, i, val){
  const [tex, grade] = val.split("|"), blank = i >= f.hz.length;
  let z = f.hz[i];
  if(blank){ const last = f.hz[f.hz.length - 1];
    z = {hz: "", top: last ? String(last.bot ?? "") : "0", bot: "", matrix: "", conc: "", depl: "", tex: "", clay: "", frag: "", grade: "", size: "", type: "", cons: "", other: "", sug: ["hz"]}; f.hz.push(z); }
  const p = presetsFor(classAt(f, i)).find(q => q.tex === tex && q.grade === grade) || {tex, grade, clay: clayFor(tex)};
  z.tex = tex; z.grade = grade; unSug(z, "tex"); unSug(z, "grade");
  z.sug = (z.sug || []).filter(k => k !== "hz");
  for(const k of ["clay","frag","size","type","cons","matrix"]){ const v = p[k] == null ? "" : String(p[k]); if(z[k] && !isSug(z, k)) continue; z[k] = v; if(v && !z.sug.includes(k)) z.sug.push(k); if(!v) unSug(z, k); }
  if(!z.clay){ z.clay = clayFor(tex); if(z.clay && !z.sug.includes("clay")) z.sug.push("clay"); }
  return blank;
}


let logPending = false;   // background updates (map look-ups) never redraw under the evaluator's typing
function renderLogSafe(){ const a = document.activeElement; if(a && $("logBody").contains(a) && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT")){ logPending = true; return; } renderLog(); }
$("logBody").addEventListener("focusout", () => setTimeout(() => { const a = document.activeElement; if(logPending && !(a && $("logBody").contains(a) && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT"))){ logPending = false; if(logId) renderLog(); } }, 0));

function quickBoxHTML(f){ const q = $("hzQuick") ? $("hzQuick").value : "";
  return `<div class="quick"><div class="ll"><input class="inp" id="hzQuick" value="${esc(q)}" placeholder="Say or type a horizon — e.g. 0-9 sil grade 2" autocomplete="off" autocapitalize="off" enterkeyhint="done" aria-label="Say or type a horizon">` +
    (SpeechRec ? `<button type="button" class="btn alt sm mic" data-a="mic" aria-label="Speak a horizon" title="Speak a horizon">🎤</button>` : "") +
    `<button type="button" class="btn sm" data-a="quick">Add</button></div><p class="hint" id="qPrev">${q ? esc(previewText(q, f)) : ""}</p></div>`; }
function limitsHTML(f){
  let h = `<h4>Limiting conditions <span>check the ones you found</span></h4><div class="lims2">`;
  for(const [k, name] of LIMS){ const l = limOf(f, k);
    h += `<div class="lim2${l.present ? " on" : ""}" data-k="${k}"><label class="chk"><input type="checkbox" data-l="present"${l.present ? " checked" : ""}> ${name}</label>` +
      (l.present ? `<span class="ll"><input class="inp num" data-l="v" value="${esc(l.v)}" inputmode="decimal" placeholder="depth" aria-label="${name} depth (in.)"><span class="u">in.</span></span><input class="inp" data-l="note" value="${esc(l.note)}" placeholder="note (optional)" aria-label="${name} note" autocomplete="off">`
        : `<span class="nf">${esc(l.v)}</span>`) + `</div>`; }
  return h + `</div>`; }
const commonGrade = (f, i, tex) => (presetsFor(classAt(f, i)).find(p => p.tex === tex) || {grade: "2"}).grade;
function classOptions(f, i, cur){ const seen = [], cls = classAt(f, i);
  for(const p of likelyBelow(f, i).map(v => ({tex: v.split("|")[0]})).concat(presetsFor(cls))) if(!seen.includes(p.tex)) seen.push(p.tex);
  for(const t of TEX_CODES) if(!seen.includes(t)) seen.push(t);
  return `<option value=""></option>` + seen.map(t => `<option value="${t}"${t === cur ? " selected" : ""}>${t.toUpperCase()}</option>`).join(""); }

function copyHole(it, src){ const f = fieldOf(it);
  f.hz = src.field.hz.map(z => ({...JSON.parse(JSON.stringify(z)), fixed: [], learned: false, sug: HZ_FIELDS.filter(k => z[k] !== "" && z[k] != null && k !== "top")}));
  f.lim = JSON.parse(JSON.stringify(src.field.lim || {}));
  for(const k of ["method","landuse","landform"]) if(src.field[k] && (!f[k] || (f.sug || []).includes(k) || f[k] === newField()[k])) f[k] = src.field[k];
  logChanged(true); note(`Copied ${src.label} — change what's different in this hole`, 4000); }
function copySources(it){ return holes().filter(o => o.id !== it.id && o.field && o.field.hz && o.field.hz.length).reverse(); }   // most recent first
function copyRowHTML(it){ const src = copySources(it); if(!src.length) return "";
  return `<div class="copyrow"><span>Copy from</span><select class="inp" id="copySrc" aria-label="Test hole to copy">${src.map((o, k) => { const z = o.field.hz, bot = z[z.length - 1].bot;
    return `<option value="${o.id}">${esc(o.label || "Test hole")}${k === 0 ? " (last)" : ""} — ${z.length} horizon${z.length > 1 ? "s" : ""} to ${esc(bot)}"</option>`; }).join("")}</select><button type="button" class="btn sm" data-a="copyprev">Copy</button></div>`; }
function siteHTML(it, f){ let h = "";
  const fS0 = k => (f.sug || []).includes(k);
  h += `<details class="sec" data-sec="site"${logSecs.has("site") ? " open" : ""}><summary>Site details <span>${esc([meta.county ? meta.county + " Co." : "", f.slope ? f.slope + "% slope" : "", f.shape, f.position, f.autoBusy ? "filling in…" : "auto"].filter(Boolean).join(" · "))}</span></summary>`;
  const mS = k => meta._auto && meta._auto[k] ? " sug" : "", fS = k => (f.sug || []).includes(k) ? " sug" : "";
  const sugChips = (k, html) => fS(k) ? html.replace('class="chips"', 'class="chips sug"') : html;
  const [lat, lon] = llOf(it.pts[0]);
  h += `<div class="jobline"><div><b>${esc(meta.client || "No applicant yet")}</b><span>${esc([meta.address, meta.address2].filter(Boolean).join(", ") || "property address not entered")}</span></div><button type="button" class="btn alt sm" data-a="job">Edit job</button></div>`;
  h += `<h4>Site <span>${f.autoBusy ? "· filling in from the map…" : ""}</span></h4>` +
    `<p class="hint">Test hole # ${esc(String(it.label || "").replace(/^(TH|T\.H\.)\s*/i, ""))} · ${lat.toFixed(6)}, ${lon.toFixed(6)}</p><div class="grid3">` +
    fld("County", `<input class="inp${mS("county")}" data-m="county" value="${esc(meta.county || "")}">`) + fld("Township / Sec.", `<input class="inp${mS("township")}" data-m="township" value="${esc(meta.township || "")}">`) +
    fld("Lot / parcel #", `<input class="inp${mS("parcel")}" data-m="parcel" value="${esc(meta.parcel || "")}">`) + `</div>` +
    `<div class="grid2">` + fld("Date", `<input class="inp${fS("date")}" data-f="date" value="${esc(f.date || "")}" autocomplete="off">`) + `</div>` +
    fld("Method", chipRow("method", [["pit","Pit"],["auger","Auger"],["probe","Probe"]], f.method)) +
    `<p class="hint">Land use, landform, position, slope and shape are at the top of the log.</p>` +
    `<div class="row"><button type="button" class="btn alt sm" data-a="auto"${f.autoBusy ? " disabled" : ""}>Fill in again from the map</button></div>`;
  h += `</details>`;
  return h; }

/* ============ soil log = the report's own form (user, latest): click a cell -> dropdown -> jumps to the next cell. No soil-property autofill. ============ */
const AUTO_SOIL = false;   // soil autofill (row presets, predicted redox, auto limits) is switched off for now; site details still fill in from the map
const MUN = (list) => list.sort((a, b) => { const p = c => { const m = /^([\d.]+)(YR|Y|R|GY|G|N)\s+([\d.]+)\/(\d+)/.exec(c) || []; const hue = {"5YR": 0, "7.5YR": 1, "10YR": 2, "2.5Y": 3, "5Y": 4}[(m[1] || "") + (m[2] || "")] ?? 5; return hue*1000 + (+m[3] || 0)*10 + (+m[4] || 0); }; return p(a) - p(b); });
const FORM_COLS = [
  {k: "hz", opts: ["A","Ap","A1","A2","Ap1","Ap2","AB","BA","BE","E","B","Bt","Bt1","Bt2","Bt3","Bt4","Btg","Btg1","Btg2","Bg","Bw","Bx","Btx","BC","BCt","BCx","BCg","C","Cd","Cg","R","O"], other: true},
  {k: "bot", opts: [], other: true, depth: true},   // a list of depths starting just below the horizon's top (user, 2026-12-03 night)
  {k: "matrix", opts: MUN(["10YR 2/1","10YR 3/1","10YR 3/2","10YR 3/3","10YR 3/4","10YR 4/1","10YR 4/2","10YR 4/3","10YR 4/4","10YR 4/6","10YR 5/1","10YR 5/2","10YR 5/3","10YR 5/4","10YR 5/5","10YR 5/6","10YR 6/1","10YR 6/2","10YR 6/3","10YR 6/4","10YR 7/1","2.5Y 4/1","2.5Y 4/2","2.5Y 4/3","2.5Y 4/4","2.5Y 5/2","2.5Y 5/3","2.5Y 5/4","2.5Y 5/5","2.5Y 6/1","7.5YR 4/4","7.5YR 5/4","7.5YR 5/6","7.5YR 5/8","7.5YR 6/6","5YR 5/4"]), other: true},
  {k: "conc", none: true, opts: MUN(["10YR 4/6","10YR 5/6","10YR 5/7","10YR 5/8","10YR 6/6","2.5Y 4/3","2.5Y 4/4","2.5Y 5/4","2.5Y 5/5","7.5YR 4/6","7.5YR 5/6","7.5YR 5/7","7.5YR 5/8","7.5YR 6/6"]), other: true},
  {k: "depl", none: true, opts: MUN(["10YR 5/1","10YR 5/2","10YR 6/1","10YR 6/2","10YR 6/3","10YR 7/1","10YR 7/2","2.5Y 4/2","2.5Y 5/1","2.5Y 5/2","2.5Y 6/1","2.5Y 7/1","5Y 4/6","5Y 5/1"]), other: true},
  {k: "tex", opts: ["sil","sicl","l","cl","sic","scl","sl","c","si","fsl","ls","s","sc","cosl","vfsl","fs","cos","lfs","vfs","lcos","lvfs"], up: true},
  {k: "clay", opts: ["5","10","12","15","16","18","20","21","22","23","24","25","27","28","30","31","32","34","35","36","38","40","42","45","50","55","60"], other: true},
  {k: "frag", opts: ["0","1","2","3","5","7","10","15","20","25","30","35","40","45","50","60","70","80"], other: true},
  {k: "grade", opts: ["0","1","2","3"]},
  {k: "size", opts: ["vf","f","m","m/co","co","vc","tn","tk"], up: true},
  {k: "type", opts: ["gr","gr/sbk","sbk","sbk/pl","abk","pl","pr","pr/pl","pr/sbk","m","sg"], up: true},
  {k: "cons", opts: ["l","vfr","fr","fr-fi","fi","vfi","efi"], up: true},
  {k: "other", input: true, wide: true}];
const showV = (c, v) => c.up ? String(v).toUpperCase().replace("M/CO", "M/Co") : v;
let formOther = null;   // {i, col} of a cell switched to typing ("other…")
function cellHTML(z, i, col){ const c = FORM_COLS[col], v = z ? (z[c.k] ?? "") : "";
  if(c.k === "bot" && formOther && formOther.i === i && formOther.col === col) return `<input class="c bot" data-z="bot" data-col="${col}" value="${esc(v)}" inputmode="decimal" enterkeyhint="next" autocomplete="off" aria-label="Bottom depth (in.)">`;
  if(c.input || (formOther && formOther.i === i && formOther.col === col)) return `<input class="c${c.wide ? " wide" : ""}" data-z="${c.k}" data-col="${col}" value="${esc(v)}" enterkeyhint="next" autocomplete="off" aria-label="${c.k}">`;
  return `<button type="button" class="c pk${c.up ? " up" : ""}" data-z="${c.k}" data-col="${col}" aria-label="${c.k}" aria-haspopup="listbox">${esc(v === "" ? "" : showV(c, v))}</button>`; }
function focusCell(i, col){ const el = $("logBody").querySelector(`.fz tr[data-i="${i}"] [data-col="${col}"]`); if(!el) return;
  if(el.classList.contains("pk")){ el.focus(); openPicker(el); } else { el.focus(); if(el.select) el.select(); } }
const hzDeep = f => { const d = Math.max(-Infinity, ...f.hz.map(z => numOr(String(z.bot).replace("+", ""))).filter(v => v != null)); return isFinite(d) ? d : null; };

/* ---- small picker that opens right below (or above) the cell, instead of the phone's full-screen list ---- */
let pickSt = null;
function closePicker(){ if(pickSt && pickSt.btn) pickSt.btn.classList.remove("picking"); pickSt = null; const p = $("pickPop"); p.hidden = true; p.innerHTML = ""; }
function limDepthItems(f){ const deep = hzDeep(f), set = new Set();
  for(const z of f.hz) for(const v of [z.top, z.bot]) if(v !== "" && v != null && String(v) !== "0") set.add(String(v));
  return [{v: "__deep", l: deep != null ? ">" + deep : ">depth of hole"}, {v: "N/A", l: "N/A"}, ...[...set].sort((a, b) => +a - +b).map(v => ({v, l: v})), {v: "__other", l: "other…"}]; }
function placePicker(btn, items, cur, info){
  /* every list in the same order (user, 2026-12-04): Type… at the very top, Build… under it (horizons), the choices, then none and the blank — at the very bottom */
  if(info.kind !== "copy"){ const sp = v => v === "__other" || v === "__build" || v === "__none" || v === "";
    items = [...items.filter(o => o.v === "__other").map(o => ({...o, l: "Type…"})), ...items.filter(o => o.v === "__build"), ...items.filter(o => !sp(o.v)), ...items.filter(o => o.v === "__none"), ...items.filter(o => o.v === "")]; }
  const pop = $("pickPop");
  pop.innerHTML = items.map(o => `<button type="button" role="option" data-v="${esc(o.v)}" aria-selected="${o.v === cur && o.v !== ""}">${esc(o.l)}</button>`).join("");
  pop.hidden = false; pickSt = {btn, ...info, at: Date.now()}; btn.classList.add("picking");
  btn.scrollIntoView({block: "nearest", inline: "nearest"});
  const MAXH = Math.min(180, Math.round(innerHeight*0.42));
  if(info.kind === "copy"){ pop.style.width = "auto"; pop.style.minWidth = "200px"; pop.style.maxWidth = (innerWidth - 12) + "px"; }
  else { const cw = btn.getBoundingClientRect().width; pop.style.width = Math.max(cw, 58) + "px"; pop.style.minWidth = ""; pop.style.maxWidth = ""; }
  const want = Math.min(pop.scrollHeight, MAXH);
  // keep the row being filled in visible: open below the row; if there's no room, scroll the log up first
  const body = info.body || $("logBody"); let r = btn.getBoundingClientRect(), below = innerHeight - r.bottom - 8;
  if(info.kind !== "copy" && below < want){ const room = body.scrollHeight - body.clientHeight - body.scrollTop, need = want - below;
    if(room > 0){ body.scrollTop += Math.min(room, need); r = btn.getBoundingClientRect(); below = innerHeight - r.bottom - 8; } }
  const above = r.top - 8, pw = pop.offsetWidth;
  pop.style.left = Math.max(6, Math.min(innerWidth - pw - 6, r.left + r.width/2 - pw/2)) + "px";
  if(below >= want || below >= above){ pop.style.maxHeight = Math.max(60, Math.min(MAXH, below)) + "px"; pop.style.top = (r.bottom + 1) + "px"; }
  else { const hgt = Math.min(MAXH, above); pop.style.maxHeight = hgt + "px"; pop.style.top = (r.top - 1 - Math.min(want, hgt)) + "px"; }
  const sel = pop.querySelector('[aria-selected="true"]') || (info.kind === "copy" ? pop.firstElementChild : [...pop.children].find(b => b.dataset.v && !b.dataset.v.startsWith("__"))) || pop.firstElementChild;
  if(sel){ sel.scrollIntoView({block: "center"}); if(matchMedia("(pointer: fine)").matches) sel.focus({preventScroll: true}); } }
function openPicker(btn){
  closePicker(); const f = fieldOf(logHole()); let items, cur, info;
  if(btn.id === "logCopy"){ const it = logHole(); info = {kind: "copy"}; cur = "";
    items = copySources(it).map((o, k) => { const z = o.field.hz; return {v: String(o.id), l: `${o.label || "Test hole"}${k === 0 ? " (last)" : ""} — ${z.length} horizon${z.length > 1 ? "s" : ""} to ${z[z.length - 1].bot}"`}; }); }
  else if(btn.dataset.lv){ const k = btn.dataset.lv; info = {kind: "lim", k, r: +btn.closest("tr").dataset.r}; cur = (f.lim[k] || {}).v ?? ""; items = [{v: "", l: "—"}, ...limDepthItems(f)]; }
  else { const col = +btn.dataset.col, i = +btn.closest("tr").dataset.i, c = FORM_COLS[col], z = f.hz[i]; info = {kind: "cell", i, col}; cur = z ? String(z[c.k] ?? "") : "";
    let opts = c.k === "hz" ? hzQuick() : c.opts;
    if(c.depth){ const top = i < f.hz.length ? (i ? numOr(f.hz[i - 1].bot) : numOr(z.top)) : (f.hz.length ? numOr(f.hz[f.hz.length - 1].bot) : 0), t0 = Math.floor(top ?? 0);
      opts = Array.from({length: 72}, (_, k) => String(t0 + 1 + k)); }
    items = [{v: "", l: "—"}, ...(c.none ? [{v: "__none", l: "none"}] : []), ...(cur && !opts.includes(cur) ? [{v: cur, l: showV(c, cur)}] : []), ...opts.map(o => ({v: o, l: showV(c, o)})), ...(c.k === "hz" ? [{v: "__build", l: "Build…"}] : []), ...(c.other ? [{v: "__other", l: "other…"}] : [])]; }
  placePicker(btn, items, cur, info);
}
function pickChoose(v){
  if(!pickSt) return; const P = pickSt; closePicker();
  if(P.kind === "fin"){ finAt = P.n; if(v === "__other"){ feOpen(P.n, true); return; }
    if(v === "__build"){ const n = P.n, F = finFields[n]; openHzBuilder(P.btn, F.get(), name => { finAt = n; feSet(name, true).then(() => feStep(1)); }); return; } feSet(v, true).then(() => feStep(1)); return; }   // Review: same dropdown as the soil log, then on to the next cell
  const f = fieldOf(logHole());
  if(P.kind === "copy"){ const it = logHole(), src = holes().find(o => String(o.id) === v); if(it && src) copyHole(it, src); return; }
  if(P.kind === "site"){ const k = P.k;
    if(v !== "__other"){ siteSet(k, v); return; }
    if(k === "slope"){ openKeypad(P.btn, {title: "Percent slope", value: "", dash: true}, t => { if(t !== "") siteSet(k, t); }); return; }   // the small keypad, with a dash for ranges
    siteOther = k; renderLog(); const el = $("logBody").querySelector(`[data-sto="${k}"]`); if(el){ el.focus(); el.select(); } return; }
  if(P.kind === "lim"){
    const put = v => { f.lim[P.k] = {...(f.lim[P.k] || {}), v, set: true}; logChanged(true);
      };   // a limiting condition stays put — no jump to the next row (user, 2026-12-04)
    if(v === "__other"){ openKeypad(P.btn, {title: "Depth to " + LIMS[P.r][1].toLowerCase() + " (in.)", value: "", na: true, gt: true}, t => put(t)); return; }   // small keypad, not the phone keyboard (user)
    put(v); return; }
  const col = P.col, i = Math.min(P.i, f.hz.length);   // a lower blank row fills the next horizon in order
  if(v === "__build"){ const z = f.hz[i]; openHzBuilder(P.btn, z ? z.hz : "", n => { formSet(i, col, n); logChanged(true); formNext(i, col); }); return; }   // the horizon builder
  if(v === "__other" && FORM_COLS[col].depth){ openKeypad(P.btn, {title: "Bottom depth (in.)", value: ""}, t => { if(t === "") return; formSet(i, col, t); logChanged(true); formNext(i, col); }); return; }   // small keypad (user)
  if(v === "__other"){ formOther = {i, col}; renderLog(); const el = $("logBody").querySelector(`.fz tr[data-i="${i}"] [data-col="${col}"]`); if(el) el.focus(); return; }
  if(v === "__none") v = "";
  if(v === "" && i >= f.hz.length){ formNext(i, col); return; }
  formSet(i, col, v); formOther = null; logChanged(true); formNext(i, col);
}
$("pickPop").addEventListener("click", ev => { const b = ev.target.closest("button[data-v]"); if(b) pickChoose(b.dataset.v); });
$("pickPop").addEventListener("keydown", ev => { const bs = [...$("pickPop").querySelectorAll("button")], k = bs.indexOf(document.activeElement);
  if(ev.key === "ArrowDown" || ev.key === "ArrowUp"){ ev.preventDefault(); const n = bs[Math.max(0, Math.min(bs.length - 1, k + (ev.key === "ArrowDown" ? 1 : -1)))]; if(n) n.focus(); }
  else if(ev.key === "Escape"){ ev.preventDefault(); const b = pickSt && pickSt.btn; closePicker(); if(b) b.focus(); }
  else if(ev.key === "Tab"){ ev.preventDefault(); if(pickSt && pickSt.kind === "cell"){ const {i, col} = pickSt; closePicker(); formNext(i, col); } else closePicker(); }
  else if(ev.key.length === 1){ const t = ev.key.toLowerCase(), n = bs.find(b => b.textContent.toLowerCase().startsWith(t)); if(n) n.focus(); } });
document.addEventListener("pointerdown", ev => { if(pickSt && !$("pickPop").contains(ev.target) && ev.target !== pickSt.btn) closePicker(); }, true);
/* ---- a small number keypad (user, 2026-12-04): depths and other numbers without the phone's half-screen keyboard — Review and the soil log ---- */
let kpSt = null;
function openKeypad(anchor, o, done, cancel){ closeKeypad(); const k = $("kpad"); kpSt = {anchor, done, cancel, v: String(o.value ?? "")};
  $("kpT").textContent = o.title || ""; $("kpGT").hidden = !o.gt; kpSt.dash = true; kpShow(); k.hidden = false;   // a dash key always (user, 2026-12-04: it replaced NA)
  const r = anchor.getBoundingClientRect(), w = k.offsetWidth, h = k.offsetHeight;
  let top = r.bottom + 4; if(top + h > innerHeight - 6) top = Math.max(6, r.top - h - 4);
  k.style.top = Math.round(top) + "px"; k.style.left = Math.round(Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width/2 - w/2))) + "px";
  if(anchor.classList) anchor.classList.add("picking"); }
function closeKeypad(){ if(!kpSt) return; const a = kpSt.anchor; if(a && a.classList) a.classList.remove("picking"); kpSt = null; $("kpad").hidden = true; }
function kpShow(){ $("kpV").textContent = kpSt.v || "\u00a0"; }
$("kpad").addEventListener("click", ev => { const b = ev.target.closest("button"); if(!b || !kpSt) return; const k = b.dataset.k;
  if(k === "ok"){ const s = kpSt; closeKeypad(); s.done(s.v.trim()); return; }
  if(k === "x"){ const s = kpSt; closeKeypad(); if(s.cancel) s.cancel(); return; }
  if(k === "del") kpSt.v = kpSt.v.slice(0, -1);
  else if(k === "NA") kpSt.v = "NA";
  else if(k === ">") kpSt.v = kpSt.v.startsWith(">") ? kpSt.v.slice(1) : ">" + (kpSt.v === "NA" ? "" : kpSt.v);
  else if(k === "-"){ if(kpSt.v && !kpSt.v.includes("-") && /\d$/.test(kpSt.v)) kpSt.v += "-"; else return; }   // a range, e.g. 6-12 (percent slope)
  else { if(kpSt.v === "NA") kpSt.v = ""; const part = kpSt.v.split("-").pop(); if(k === "." && part.includes(".")) return; if(kpSt.v.replace(/\D/g, "").length >= (kpSt.v.includes("-") ? 6 : 4)) return; kpSt.v += k; }
  kpSt.typed = true; kpShow(); });
/* a tap outside the keypad keeps what was typed — no need to press OK (user, 2026-12-04); nothing typed = nothing changes */
document.addEventListener("pointerdown", ev => { if(kpSt && !$("kpad").contains(ev.target) && ev.target !== kpSt.anchor){ const s = kpSt; closeKeypad(); if(s.typed) s.done(s.v.trim()); else if(s.cancel) s.cancel(); } }, true);
addEventListener("keydown", ev => { if(!kpSt) return; if(ev.key === "-" && kpSt.dash){ ev.preventDefault(); $("kpad").querySelector('[data-k="-"]').click(); return; } if(/^[0-9.]$/.test(ev.key)){ ev.preventDefault(); $("kpad").querySelector(`[data-k="${ev.key}"]`).click(); }
  else if(ev.key === "Backspace"){ ev.preventDefault(); $("kpad").querySelector('[data-k="del"]').click(); } else if(ev.key === "Enter"){ ev.preventDefault(); $("kpad").querySelector('[data-k="ok"]').click(); }
  else if(ev.key === "Escape"){ ev.preventDefault(); $("kpad").querySelector('[data-k="x"]').click(); } }, true);
$("logBody").addEventListener("scroll", () => { if(pickSt && !pickSt.placing && Date.now() - (pickSt.at || 0) > 300) closePicker(); }, {passive: true});
/* limiting conditions in the soil log (user, 2026-12-04): on a touch screen a tap opens the small keypad, not the phone keyboard */
function limKeypad(el){ const f = fieldOf(logHole()), k = el.dataset.lv, r = +el.closest("tr").dataset.r;
  openKeypad(el, {title: "Depth to " + LIMS[r][1].toLowerCase() + " (in.)", value: el.value === "NA" ? "" : el.value, na: true, gt: true}, v => {
    f.lim[k] = {...(f.lim[k] || {}), v, set: true}; el.value = v; logChanged(true); }); }   // no jump to the next row, nothing left picked (user, 2026-12-04)
$("logBody").addEventListener("pointerdown", ev => { const el = ev.target.closest("input[data-lv]"); if(!el || !matchMedia("(pointer: coarse)").matches) return;
  ev.preventDefault(); el.blur(); limKeypad(el); });
$("logBody").addEventListener("focusin", ev => { const el = ev.target.closest("input[data-lv]"); if(el && matchMedia("(pointer: coarse)").matches){ el.blur(); if(!kpSt) limKeypad(el); } });
$("logBody").addEventListener("click", ev => { const b = ev.target.closest(".pk"); if(!b) return; if(pickSt && pickSt.btn === b){ closePicker(); return; } openPicker(b); });
$("logBody").addEventListener("click", ev => { const b = ev.target.closest("button[data-st]"); if(!b) return; if(pickSt && pickSt.btn === b){ closePicker(); return; } openSitePicker(b); });
const siteOtherDone = el => { const k = el.dataset.sto; siteOther = null; siteSet(k, el.value.trim()); };
$("logBody").addEventListener("keydown", ev => { const el = ev.target.closest && ev.target.closest("[data-sto]"); if(!el) return;
  if(ev.key === "Enter"){ ev.preventDefault(); siteOtherDone(el); } else if(ev.key === "Escape"){ ev.preventDefault(); siteOther = null; renderLog(); } });
$("logBody").addEventListener("focusout", ev => { const el = ev.target.closest && ev.target.closest("[data-sto]"); if(el && siteOther) setTimeout(() => { if(siteOther === el.dataset.sto) siteOtherDone(el); }, 0); });

/* the site lines of the form, at the top of the soil log (user, 2026-12-04): filled in from the map (ochre) and changed with a tap */
const SITE_TOP = [["landuse", "Land Use / Vegetation"], ["landform", "Landform"], ["position", "Position on Landform"], ["slope", "Percent Slope"], ["shape", "Shape of Slope"]];
const SLOPES = ["0-2", "2-6", "6-12", "12-18", "18-25", "25-35", "35-50"];
/* the Land Use / Vegetation choices are the evaluator's own — Settings → Preferences (user, 2026-12-04) */
const LANDUSE_KEY = KEY + "-landuse", LANDUSE_DEF = ["Hay field", "Corn field", "Soybean stubble", "Crop field", "Pasture", "Mowed grass", "Lawn", "Woods", "Brush", "Fallow field"];
function landUses(){ try { const a = JSON.parse(localStorage.getItem(LANDUSE_KEY) || "null"); if(Array.isArray(a) && a.length) return a; } catch(e){} return LANDUSE_DEF.slice(); }
let siteOther = null;   // the site line being typed into (land use "type…")
function siteTopHTML(f){ const sug = k => (f.sug || []).includes(k), cell = ([k, label]) => { const v = f[k] ?? "", shown = k === "slope" && v !== "" ? String(v).replace(/%$/, "") : v;
    const box = siteOther === k ? `<input class="sv inp" data-sto="${k}" value="${esc(v)}" autocomplete="off" enterkeyhint="done" aria-label="${label}">`
      : `<button type="button" class="sv${sug(k) ? " sug" : ""}${v === "" ? " empty" : ""}" data-st="${k}" aria-label="${label}: ${esc(shown || "not set")}">${esc(shown) || "&nbsp;"}</button>`;
    return `<div class="sl"><span>${label}:</span>${box}</div>`; };
  return `<div class="sitetop"><div>${SITE_TOP.slice(0, 3).map(cell).join("")}</div><div>${SITE_TOP.slice(3).map(cell).join("")}</div></div>`; }
function openSitePicker(btn){ const k = btn.dataset.st, f = fieldOf(logHole()), cur = String(f[k] ?? "");
  if(k === "slope"){ openKeypad(btn, {title: "Percent slope", value: cur.replace(/%$/, "")}, t => siteSet("slope", t)); return; }   // straight to the small keypad (user, 2026-12-04)
  const opts = k === "landuse" ? landUses() : k === "landform" ? LANDFORMS : k === "position" ? POSITIONS : k === "shape" ? SHAPES : SLOPES;
  const other = {v: "__other", l: k === "slope" ? "other…" : k === "landuse" ? "Custom…" : "type…"};
  const items = [...(k === "landuse" ? [other] : []), {v: "", l: "—"}, ...(cur && !opts.some(o => o.toLowerCase() === cur.toLowerCase()) ? [{v: cur, l: cur}] : []), ...opts.map(o => ({v: o, l: o})), ...(k === "landuse" ? [] : [other])];   // land use: Custom… first (user, 2026-12-04)
  placePicker(btn, items, opts.find(o => o.toLowerCase() === cur.toLowerCase()) || cur, {kind: "site", k}); }
function siteSet(k, v){ const f = fieldOf(logHole()); f[k] = v; if(f.sug) f.sug = f.sug.filter(x => x !== k); logChanged(true); }
function renderForm(it, f){
  const body = $("logBody"), keep = body.scrollTop;
  const rowHTML = (z, i, blank) => { const top = blank ? (i > f.hz.length ? "" : f.hz.length ? f.hz[f.hz.length - 1].bot : "0") : (i ? f.hz[i - 1].bot : (z.top !== "" && z.top != null ? z.top : "0"));
    let r = `<tr data-i="${i}"${blank ? ' class="blank"' : ""}>`;
    FORM_COLS.forEach((c, col) => { r += c.k === "bot" ? `<td class="dep"><span>${esc(top ?? "")}</span><b>-</b>${cellHTML(z, i, col)}</td>` : `<td>${cellHTML(z, i, col)}</td>`; });
    return r + `<td class="x">${blank ? "" : `<button type="button" data-a="delhz" aria-label="Delete row ${i + 1}">✕</button>`}</td></tr>`; };
  $("logCopy").hidden = !!f.hz.length || !copySources(it).length;
  let h = siteTopHTML(f) + `<div class="tblwrap"><table class="hzt fz"><colgroup><col class="k-hz"><col class="k-dep"><col class="k-mx"><col class="k-cx"><col class="k-dx"><col class="k-tx"><col class="k-cl"><col class="k-fr"><col class="k-gd"><col class="k-sz"><col class="k-ty"><col class="k-cs"><col class="k-ot"><col class="k-del"></colgroup><thead>` +
    `<tr><th colspan="2"><b>Soil Profile</b></th><th colspan="3"><b>Estimating Soil Saturation</b></th><th colspan="7"><b>Estimating Soil Permeability</b></th><th rowspan="3"><b>Other Soil Features</b></th><th rowspan="3"></th></tr>` +
    `<tr><th rowspan="2">Horizon</th><th rowspan="2">Depth<br>(inches)</th><th rowspan="2">Matrix<br>Color</th><th colspan="2">Redoximorphic Features</th><th colspan="3">Texture</th><th colspan="3">Structure</th><th rowspan="2">Consis&shy;tence</th></tr>` +
    `<tr><th>Concen&shy;trations</th><th>Deple&shy;tions</th><th>Class</th><th>Approx. % Clay</th><th>Approx. % Frag.</th><th>Grade</th><th>Size</th><th>Type (shape)</th></tr></thead><tbody>` +
    f.hz.map((z, i) => rowHTML(z, i, false)).join("") + Array.from({length: Math.max(0, Math.min(HZ_MAX - f.hz.length, Math.max(1, FORM_MIN_ROWS - f.hz.length)))}, (_, k) => rowHTML(null, f.hz.length + k, true)).join("") + `</tbody></table></div>` +
    (f.hz.length >= HZ_MAX ? `<p class="hint hzmax">${HZ_MAX} horizons — all the report form has room for.</p>` : "");
  // limiting conditions, as on the form: pick the depth (or not found) from a list
  const deep = hzDeep(f), tops = [...new Set(f.hz.map(z => String(z.top ?? "")).concat(f.hz.map(z => String(z.bot ?? ""))).filter(v => v !== "" && v !== "0"))].sort((a, b) => +a - +b);
  h += `<div class="tblwrap lt"><table class="hzt flim"><colgroup><col style="width:41%"><col style="width:17%"><col></colgroup><thead><tr><th><b>Limiting Conditions</b></th><th>Depth to (in.)</th><th>Descriptive Notes</th></tr></thead><tbody>`;
  LIMS.forEach(([k, name], r) => { const l = f.lim[k] || {}, v = l.v ?? "", known = ["", "__deep", "n/a"].includes(v) || tops.includes(String(v));
    h += `<tr data-k="${k}" data-r="${r}"><td class="lname">${name}</td><td><input class="c lv" data-lv="${k}" value="${esc(limOf(f, k).blank ? "" : limOf(f, k).v)}" placeholder="${esc(limDefault(f))}" inputmode="${matchMedia("(pointer: coarse)").matches ? "none" : "decimal"}" enterkeyhint="next" autocomplete="off" aria-label="${name} depth (in.)"></td>`+
      `<td><input class="c wide" data-ln="${k}" value="${esc(l.note || "")}" autocomplete="off" aria-label="${name} notes"></td></tr>`; });
  h += `</tbody></table></div>` + fld("Remarks / risk factors", `<textarea class="inp" data-f="remarks" rows="2">${esc(f.remarks || "")}</textarea>`);
  // no Site details section at the bottom any more (user, 2026-12-04): the site lines are at the top; county / township / lot are on Job info
  const warn = checks(f); if(warn.length) h += `<div class="warn">${warn.map(w => `<p>⚠ ${esc(w)}</p>`).join("")}</div>`;
  body.innerHTML = h; body.scrollTop = keep;
}
/* ---- horizon names (user, 2026-12-04, from the NRCS Field Book v4.0, pp. 2-2 to 2-5): the usual names one tap away, most-used first,
   and "Build…" — a small panel that puts a name together the book's way: discontinuity number + master + suffixes + subdivision ---- */
const HZ_COMMON = ["A", "Ap", "Bt1", "Bt2", "Bt3", "BE", "Bx", "Btx", "BC", "BCt", "C"];   // most used in the evaluator's past reports
const HZ_RECENT_KEY = KEY + "-hzrecent";
const hzRecent = () => { try { const a = JSON.parse(localStorage.getItem(HZ_RECENT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; } };
function hzRemember(n){ if(!n) return; const base = new Set([...HZ_COMMON, ...FORM_COLS[0].opts]); if(base.has(n)) return;   // built names join the quick list
  try { localStorage.setItem(HZ_RECENT_KEY, JSON.stringify([n, ...hzRecent().filter(x => x !== n)].slice(0, 8))); } catch(e){} }
const hzQuick = () => [...new Set([...hzRecent(), ...HZ_COMMON, ...FORM_COLS[0].opts])];
const HZB_MASTER = ["O", "A", "E", "B", "C", "R", "AB", "BA", "BE", "BC", "CB", "E/B", "B/E"];
const HZB_SUF = ["p", "t", "g", "x", "d", "w", "k", "b", "c", "ss"], HZB_MORE = ["a", "e", "i", "h", "s", "o", "q", "r", "m", "n", "y", "z", "f", "ff", "j", "jj", "kk", "yy", "se", "u", "v"];
const HZB_FIRST = "adehiorstw", HZB_LAST = ["c", "f", "ff", "g", "m", "v", "x"];   // Soil Taxonomy order: t, w… first; c, f, g, m, v, x last; b at the very end
let hzb = null;
function hzbParse(v){ const m = /^([2-9])?(E\/B|B\/E|AB|BA|BE|BC|CB|O|A|E|B|C|R)((?:ss|se|ff|jj|kk|yy|[a-z])*)([1-9])?$/.exec(String(v || "").trim());
  if(!m) return {pre: "", mas: "", suf: [], num: ""};
  const suf = []; let r = m[3]; while(r){ const two = r.slice(0, 2); if(["ss", "se", "ff", "jj", "kk", "yy"].includes(two)){ suf.push(two); r = r.slice(2); } else { suf.push(r[0]); r = r.slice(1); } }
  return {pre: m[1] || "", mas: m[2], suf, num: m[4] || ""}; }
const hzbOk = (sx, mas) => !mas ? true : ["a", "e", "i"].includes(sx) ? mas === "O" : sx === "w" ? mas === "B" : sx === "b" ? mas[0] !== "C" : true;
function hzbName(st){ if(!st.mas) return ""; const suf = st.suf.filter(x => hzbOk(x, st.mas));
  const rank = x => x === "b" ? 3 : HZB_LAST.includes(x) ? 2 : HZB_FIRST.includes(x) && x.length === 1 ? 0 : 1;
  return st.pre + st.mas + [...suf].sort((a, b) => rank(a) - rank(b) || suf.indexOf(a) - suf.indexOf(b)).join("") + st.num; }
function openHzBuilder(anchor, cur, done){ closeKeypad(); const st = hzbParse(cur); hzb = {anchor, done, st, more: st.suf.some(x => HZB_MORE.includes(x))}; hzbRender(); const el = $("hzb"); el.hidden = false;
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  let top = r.bottom + 4; if(top + h > innerHeight - 6) top = Math.max(6, r.top - h - 4); if(top + h > innerHeight - 6) top = Math.max(6, (innerHeight - h)/2);
  el.style.top = Math.round(top) + "px"; el.style.left = Math.round(Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width/2 - w/2))) + "px";
  if(anchor.classList) anchor.classList.add("picking"); }
function closeHzBuilder(){ if(!hzb) return; const a = hzb.anchor; if(a && a.classList) a.classList.remove("picking"); hzb = null; $("hzb").hidden = true; }
function hzbRender(){ const st = hzb.st, name = hzbName(st), b = (k, v, on, dis, lab) => `<button type="button" data-${k}="${esc(v)}" aria-pressed="${on}"${dis ? " disabled" : ""}>${esc(lab || v)}</button>`;
  $("hzb").innerHTML = `<div class="hzbh"><span>Horizon</span><b>${esc(name) || "&nbsp;"}</b></div>` +
    `<div class="hzbl">Master</div><div class="hzbg m">${HZB_MASTER.map(m => b("m", m, st.mas === m, false)).join("")}</div>` +
    `<div class="hzbl">Suffixes <span>tap one or more</span></div><div class="hzbg s">${HZB_SUF.map(x => b("s", x, st.suf.includes(x), !hzbOk(x, st.mas))).join("")}` +
      (hzb.more ? HZB_MORE.map(x => b("s", x, st.suf.includes(x), !hzbOk(x, st.mas))).join("") : "") + `<button type="button" data-more="1" class="more">${hzb.more ? "less" : "more…"}</button></div>` +
    `<div class="hzbl">Subdivision</div><div class="hzbg n">${["", "1", "2", "3", "4", "5"].map(n => b("n", n, st.num === n, false, n || "–")).join("")}</div>` +
    `<div class="hzbl">Parent material change</div><div class="hzbg n">${["", "2", "3", "4"].map(n => b("p", n, st.pre === n, false, n || "–")).join("")}</div>` +
    `<div class="hzbf"><button type="button" data-x="1">✕</button><button type="button" data-ok="1" class="ok"${name ? "" : " disabled"}>Use ${esc(name) || "it"}</button></div>`; }
$("hzb").addEventListener("click", ev => { const t = ev.target.closest("button"); if(!t || !hzb || t.disabled) return; const st = hzb.st, d = t.dataset;
  if(d.m != null){ st.mas = d.m; st.suf = st.suf.filter(x => hzbOk(x, st.mas)); }
  else if(d.s != null){ st.suf = st.suf.includes(d.s) ? st.suf.filter(x => x !== d.s) : [...st.suf, d.s]; }
  else if(d.n != null) st.num = d.n; else if(d.p != null) st.pre = d.p; else if(d.more){ hzb.more = !hzb.more; }
  else if(d.x){ closeHzBuilder(); return; }
  else if(d.ok){ const n = hzbName(st), h = hzb; closeHzBuilder(); if(n){ hzRemember(n); h.done(n); } return; }
  hzbRender(); });
document.addEventListener("pointerdown", ev => { if(hzb && !$("hzb").contains(ev.target) && ev.target !== hzb.anchor) closeHzBuilder(); }, true);
const HZ_MAX = 7;   // the ODH report form has room for 7 horizons (user, 2026-12-04): no more can be added
const hzFull = () => note(`The report form has room for ${HZ_MAX} horizons — no more can be added.`, 3500);
const FORM_MIN_ROWS = 3;   // the soil log always opens with at least 3 horizon rows ready (user); one blank row stays after the last horizon
function formSet(i, col, value){   // store a cell's value; a value in a blank row starts a new horizon (always the next one in order)
  const f = fieldOf(logHole()), c = FORM_COLS[col]; if(i > f.hz.length) i = f.hz.length;
  if(i >= f.hz.length){ if(value === "") return false; if(f.hz.length >= HZ_MAX){ hzFull(); return false; } const last = f.hz[f.hz.length - 1];
    const z = {top: last ? String(last.bot ?? "") : "0", sug: []}; for(const k of HZ_FIELDS) if(z[k] == null) z[k] = ""; f.hz.push(z); }
  const z = f.hz[i]; z[c.k] = value;
  if(c.k === "bot"){ const nx = f.hz[i + 1]; if(nx) nx.top = value; }
  return true; }
function formNext(i, col){ if(col + 1 < FORM_COLS.length && FORM_COLS[col + 1].k !== "other") focusCell(i, col + 1); else focusCell(i + 1, 0); }   // skips Other soil features (user)
$("logBody").addEventListener("change", ev => {
  const el = ev.target, tr = el.closest && el.closest(".fz tr[data-i]");
  if(tr && el.dataset.col != null && el.tagName === "SELECT"){ ev.stopImmediatePropagation(); const i = +tr.dataset.i, col = +el.dataset.col;
    if(el.value === "__other"){ formOther = {i, col}; renderLog(); focusCell(i, col); return; }
    if(el.value === "__none"){ if(i < fieldOf(logHole()).hz.length) formSet(i, col, ""); formOther = null; logChanged(true); formNext(i, col); return; }
    formSet(i, col, el.value); formOther = null; logChanged(true); formNext(i, col); return; }
  const lv = el.dataset && el.dataset.lv;
  if(lv){ ev.stopImmediatePropagation(); const f = fieldOf(logHole()), r = +el.closest("tr").dataset.r;
    if(el.value === "__other"){ const v = prompt("Depth to " + LIMS[r][1] + " (in.)", ""); if(v == null){ renderLog(); return; } f.lim[lv] = {...(f.lim[lv] || {}), v: v.trim(), set: true}; }
    else f.lim[lv] = {...(f.lim[lv] || {}), v: el.value, set: true};
    logChanged(true); return; }
}, true);
$("logBody").addEventListener("input", ev => { const el = ev.target;
  if(el.dataset && el.dataset.lv && el.tagName === "INPUT"){ const f = fieldOf(logHole()); f.lim[el.dataset.lv] = {...(f.lim[el.dataset.lv] || {}), v: el.value.trim(), set: true}; saveLogSoon(); ev.stopImmediatePropagation(); return; }
  if(el.dataset && el.dataset.ln){ const f = fieldOf(logHole()); f.lim[el.dataset.ln] = {...(f.lim[el.dataset.ln] || {}), note: el.value, set: true}; saveLogSoon(); ev.stopImmediatePropagation(); return; }
  const tr = el.closest && el.closest(".fz tr[data-i]");
  if(tr && el.tagName === "INPUT" && el.dataset.col != null){ ev.stopImmediatePropagation(); const i = +tr.dataset.i, col = +el.dataset.col, f = fieldOf(logHole());
    const isNew = i >= f.hz.length, at = Math.min(i, f.hz.length); if(!formSet(i, col, el.value)) return;
    if(isNew){ logChanged(true); focusCell(at, col); const n = $("logBody").querySelector(`.fz tr[data-i="${at}"] [data-col="${col}"]`); if(n && n.setSelectionRange) n.setSelectionRange(n.value.length, n.value.length); return; }
    if(FORM_COLS[col].k === "bot"){ const sp = $("logBody").querySelector(`.fz tr[data-i="${i + 1}"] .dep span`); if(sp) sp.textContent = el.value; refreshDeep(f); }
    saveLogSoon(); } }, true);
$("logBody").addEventListener("keydown", ev => { const el = ev.target;
  if(ev.key === "Enter" && el.dataset && el.dataset.lv){ ev.preventDefault(); ev.stopImmediatePropagation(); el.blur(); return; }   // stays on this row (user)
  const tr = el.closest && el.closest(".fz tr[data-i]");
  if(tr && ev.key === "Enter" && el.tagName === "INPUT"){ ev.preventDefault(); ev.stopImmediatePropagation(); const i = +tr.dataset.i, col = +el.dataset.col; formOther = null; if(FORM_COLS[col].k === "bot" || el.dataset.col) { logChanged(true); formNext(i, col); } } }, true);
function refreshDeep(f){ const d = hzDeep(f); for(const o of $("logBody").querySelectorAll('.flim option[value="__deep"]')) o.textContent = d != null ? ">" + d : ">depth of hole"; }

function renderQuick(it, f){
  const body = $("logBody"), keep = body.scrollTop, gl = innerWidth < 600 ? {"0": "0", "1": "1", "2": "2", "3": "3"} : {"0": "0 structureless", "1": "1 weak", "2": "2 moderate", "3": "3 strong"};
  const row = (z, i, blank) => { const top = blank ? (f.hz.length ? f.hz[f.hz.length - 1].bot : "0") : (i ? f.hz[i - 1].bot : (z.top || "0"));
    return `<tr data-i="${i}"${blank ? ' class="blank"' : ""}><td class="dep">${!blank && i === 0 ? `<input class="c top" data-z="top" value="${esc(top)}" inputmode="decimal" aria-label="Top depth">` : `<span>${esc(top ?? "")}</span>`}<b>–</b><input class="c bot" data-z="bot" value="${blank ? "" : esc(z.bot ?? "")}" inputmode="decimal" aria-label="Bottom depth (in.)"></td>` +
      `<td><select class="c up" data-q="tex" aria-label="Class">${classOptions(f, i, z ? z.tex : "")}</select></td>` +
      `<td><select class="c${z && isSug(z, "grade") ? " sug" : ""}" data-q="grade" aria-label="Grade"><option value=""></option>${["0","1","2","3"].map(g => `<option value="${g}"${z && String(z.grade) === g ? " selected" : ""}>${gl[g]}</option>`).join("")}</select></td>` +
      `<td><input class="c" data-z="hz" value="${blank ? "" : esc(z.hz || "")}" list="hzNames" placeholder="—" aria-label="Horizon (optional)"></td>` +
      `<td class="x">${blank ? "" : `<button type="button" data-a="delhz" aria-label="Delete row ${i + 1}">✕</button>`}</td></tr>`; };
  let h = quickBoxHTML(f) + (f.hz.length ? "" : copyRowHTML(it)) + `<table class="qt"><thead><tr><th>Depth (in.)</th><th>Class</th><th>Grade</th><th>Horizon <span>optional</span></th><th></th></tr></thead><tbody>` +
    f.hz.map((z, i) => row(z, i, false)).join("") + row(null, f.hz.length, true) + `</tbody></table>`;
  h += `<p class="hint">Pick the class and grade; the rest of the row (clay %, structure, consistence, colors) fills in from past reports — see Full form.</p>` + limitsHTML(f);
  const warn = checks(f); if(warn.length) h += `<div class="warn">${warn.map(w => `<p>⚠ ${esc(w)}</p>`).join("")}</div>`;
  body.innerHTML = h; body.scrollTop = keep;
}
let logMode = "quick";
function renderLog(){ logPending = false;

  const it = logHole(); if(!it){ closeLog(); return; }
  const f = fieldOf(it), body = $("logBody"), keepScroll = body.scrollTop, cp = countyProfile(it);
  $("logT").innerHTML = esc(it.label || "Test hole") + '<span class="sub"> — soil profile</span>'; $("logMode").hidden = true;
  if(logMode === "quick"){ renderForm(it, f); return; }
  let h = quickBoxHTML(f);
  // horizons: the report's own table; the Soil dropdown on each row fills the row from past reports
  const tops = f.hz.map((z, i) => i ? f.hz[i-1].bot : (z.top !== "" && z.top != null ? z.top : "0"));
  const rowHTML = (z, i, blank) => { const c = k => z && isSug(z, k) ? " sug" : "", v = k => esc(z ? z[k] ?? "" : "");
    const cls = classAt(f, i), cur = z && z.tex ? `${z.tex}|${z.grade}` : "";
    return `<tr data-i="${i}"${blank ? ' class="blank"' : ""}><td class="pick"><select data-r="preset" aria-label="Soil for row ${i + 1}">${presetOptions(cls, cur, blank, f, i)}</select></td>` +
      `<td><input class="c" data-z="hz" value="${blank ? "" : v("hz")}" list="hzNames" aria-label="Horizon (fill in yourself)"></td>` +
      `<td class="dep">${i === 0 && !blank ? `<input class="c top${c("top")}" data-z="top" value="${esc(tops[0])}" inputmode="decimal" aria-label="Top depth">` : `<span>${esc(blank ? (f.hz.length ? f.hz[f.hz.length-1].bot : "0") : tops[i])}</span>`}<b>–</b><input class="c bot${blank ? "" : c("bot")}" data-z="bot" value="${blank ? "" : v("bot")}" inputmode="decimal" placeholder="${blank ? "" : "?"}" aria-label="Bottom depth"></td>` +
      `<td><input class="c${c("matrix")}" data-z="matrix" value="${v("matrix")}" list="mxList" aria-label="Matrix color"></td>` +
      `<td><input class="c${c("conc")}" data-z="conc" value="${v("conc")}" list="cxList" aria-label="Concentrations"></td>` +
      `<td><input class="c${c("depl")}" data-z="depl" value="${v("depl")}" list="dxList" aria-label="Depletions"></td>` +
      `<td><select class="c up${c("tex")}" data-z="tex" aria-label="Texture class"><option value=""></option>${TEX_CODES.map(t => `<option value="${t}"${z && z.tex === t ? " selected" : ""}>${t.toUpperCase()}</option>`).join("")}</select></td>` +
      `<td><input class="c n${c("clay")}" data-z="clay" value="${v("clay")}" inputmode="decimal" aria-label="% clay"></td>` +
      `<td><input class="c n${c("frag")}" data-z="frag" value="${v("frag")}" inputmode="decimal" aria-label="% fragments"></td>` +
      `<td><select class="c${c("grade")}" data-z="grade" aria-label="Grade"><option value=""></option>${["0","1","2","3"].map(g => `<option${z && String(z.grade) === g ? " selected" : ""}>${g}</option>`).join("")}</select></td>` +
      `<td><input class="c up${c("size")}" data-z="size" value="${v("size")}" list="szList" aria-label="Size"></td>` +
      `<td><input class="c up${c("type")}" data-z="type" value="${v("type")}" list="tyList" aria-label="Type"></td>` +
      `<td><select class="c up${c("cons")}" data-z="cons" aria-label="Consistence"><option value=""></option>${["l","vfr","fr","fr-fi","fi","vfi","efi"].map(k => `<option value="${k}"${z && z.cons === k ? " selected" : ""}>${k.toUpperCase()}</option>`).join("")}</select></td>` +
      `<td><input class="c wide" data-z="other" value="${v("other")}" aria-label="Other soil features"></td>` +
      `<td class="x">${blank ? "" : `<button type="button" data-a="delhz" aria-label="Delete ${esc(z.hz)}">✕</button>`}</td></tr>`; };
  h += `<div class="tblwrap"><table class="hzt"><colgroup><col class="k-pick"><col class="k-hz"><col class="k-dep"><col class="k-mx"><col class="k-cx"><col class="k-dx"><col class="k-tx"><col class="k-cl"><col class="k-fr"><col class="k-gd"><col class="k-sz"><col class="k-ty"><col class="k-cs"><col class="k-ot"><col class="k-del"></colgroup><thead><tr><th rowspan="2" class="pick">Soil</th><th rowspan="2">Horizon</th><th rowspan="2">Depth<br>(inches)</th><th colspan="3">Munsell color · redox</th><th colspan="3">Texture</th><th colspan="3">Structure</th><th rowspan="2">Consis&shy;tence</th><th rowspan="2">Other soil features</th><th rowspan="2"></th></tr>` +
    `<tr><th>Matrix</th><th>Concen&shy;trations</th><th>Deple&shy;tions</th><th>Class</th><th>% Clay</th><th>% Frag.</th><th>Grade</th><th>Size</th><th>Type</th></tr></thead><tbody>` +
    f.hz.map((z, i) => rowHTML(z, i, false)).join("") + Array.from({length: Math.max(1, FORM_MIN_ROWS - f.hz.length)}, (_, k) => rowHTML(null, f.hz.length + k, true)).join("") + `</tbody></table></div>`;
  if(!f.hz.length) h += copyRowHTML(it);
  h += `<p class="hint">Pick the soil on the left of a row — the rest of the row fills in from your past reports (ochre). Type each horizon's bottom depth; the next one starts there. Enter the PSWT where you see it in Limiting conditions — concentrations and depletions fill in from that depth down.</p>`;
  // folded: limiting conditions + remarks
  const p = limOf(f, "pswt"), r = limOf(f, "restrictive");
  h += limitsHTML(f);
  h += fld("Remarks / risk factors", `<textarea class="inp" data-f="remarks" rows="2">${esc(f.remarks || "")}</textarea>`);
  
  // folded: site + job (filled in automatically)
  const fS0 = k => (f.sug || []).includes(k);
  h += `<details class="sec" data-sec="site"${logSecs.has("site") ? " open" : ""}><summary>Site details <span>${esc([meta.county ? meta.county + " Co." : "", f.slope ? f.slope + "% slope" : "", f.shape, f.position, f.autoBusy ? "filling in…" : "auto"].filter(Boolean).join(" · "))}</span></summary>`;
  const mS = k => meta._auto && meta._auto[k] ? " sug" : "", fS = k => (f.sug || []).includes(k) ? " sug" : "";
  const sugChips = (k, html) => fS(k) ? html.replace('class="chips"', 'class="chips sug"') : html;
  const [lat, lon] = llOf(it.pts[0]);
  h += `<div class="jobline"><div><b>${esc(meta.client || "No applicant yet")}</b><span>${esc([meta.address, meta.address2].filter(Boolean).join(", ") || "property address not entered")}</span></div><button type="button" class="btn alt sm" data-a="job">Edit job</button></div>`;
  h += `<h4>Site <span>${f.autoBusy ? "· filling in from the map…" : ""}</span></h4>` +
    `<p class="hint">Test hole # ${esc(String(it.label || "").replace(/^(TH|T\.H\.)\s*/i, ""))} · ${lat.toFixed(6)}, ${lon.toFixed(6)}</p><div class="grid3">` +
    fld("County", `<input class="inp${mS("county")}" data-m="county" value="${esc(meta.county || "")}">`) + fld("Township / Sec.", `<input class="inp${mS("township")}" data-m="township" value="${esc(meta.township || "")}">`) +
    fld("Lot / parcel #", `<input class="inp${mS("parcel")}" data-m="parcel" value="${esc(meta.parcel || "")}">`) + `</div>` +
    `<div class="grid2">` + fld("Date", `<input class="inp${fS("date")}" data-f="date" value="${esc(f.date || "")}" autocomplete="off">`) + fld("Land use / vegetation", inp("landuse", f.landuse, "e.g. hay field", 'list="luList"')) + `</div>` +
    fld("Method", chipRow("method", [["pit","Pit"],["auger","Auger"],["probe","Probe"]], f.method)) +
    fld("Landform", sugChips("landform", chipRow("landform", LANDFORMS.map(v => [v, v]), f.landform))) +
    fld("Position on landform", sugChips("position", chipRow("position", POSITIONS.map(v => [v, v]), f.position))) +
    `<div class="grid2">` + fld("Percent slope", `<input class="inp${fS("slope")}" data-f="slope" value="${esc(f.slope ?? "")}" placeholder="e.g. 3-8" inputmode="decimal" autocomplete="off">`) +
    fld("Shape of slope", sugChips("shape", chipRow("shape", SHAPES.map(v => [v, v]), f.shape))) + `</div>` +
    `<div class="row"><button type="button" class="btn alt sm" data-a="auto"${f.autoBusy ? " disabled" : ""}>Fill in again from the map</button></div>`;
  h += `</details>`;
  const warn = checks(f); if(warn.length) h += `<div class="warn">${warn.map(w => `<p>⚠ ${esc(w)}</p>`).join("")}</div>`;
  body.innerHTML = h; body.scrollTop = keepScroll;
}

/* ---- redox suggestions from past reports (FD.redox): continues below once it starts, Bx/BC, low-chroma matrix the evaluator typed, top >= 12 in.; never in A ---- */
function redoxSuggest(f){
  const R = FD.redox || {byHorizon: {}, startDepth: 12}; let active = false, changed = false;
  f.hz.forEach((z, i) => {
    const k = classAt(f, i), fixed = z.fixed || [], typedChroma = !isSug(z, "matrix") && z.matrix ? chromaOf(z.matrix) : null;
    // the evaluator's PSWT decides: past reports had depletions in 95% of horizons at/below it and 1% above it
    const PL = limOf(f, "pswt"), psN = PL.present ? numOr(PL.v) : null, t0 = numOr(z.top) ?? 0, b0 = numOr(z.bot) ?? 0;
    const want = psN != null && (t0 >= psN || (b0 > psN && t0 < psN));   // past reports: depletions in 95% of horizons at/below the PSWT, 1% above
    const d = R.byHorizon[k] || R.byHorizon.Bt || {};
    for(const key of ["conc", "depl"]){
      if(fixed.includes(key) || (z[key] && !isSug(z, key))) continue;   // the evaluator's own entry (or a deliberate blank) is kept
      const near = f.hz.slice(0, i).reverse().find(o => o[key]);
      const v = want ? ((near && near[key]) || d[key] || (key === "depl" ? "10YR 6/2" : "10YR 5/6")) : "";
      if(z[key] !== v){ z[key] = v; changed = true; }
      z.sug = z.sug || []; if(v){ if(!z.sug.includes(key)) z.sug.push(key); } else unSug(z, key);
    }
    if(z.conc || z.depl) active = true;
  });
  return changed;
}
function syncRedoxCells(f){ f.hz.forEach((z, i) => { for(const key of ["conc", "depl"]){ const el = $("logBody").querySelector(`.hzt tr[data-i="${i}"] [data-z="${key}"]`);
  if(el && document.activeElement !== el){ el.value = z[key] || ""; el.classList.toggle("sug", isSug(z, key)); } } }); }

function refreshNF(f){ for(const el of $("logBody").querySelectorAll(".lim2:not(.on) .nf")){ el.textContent = limOf(f, el.closest(".lim2").dataset.k).v; } }   // ">48" follows the hole depth as it's typed
function logChanged(rerender){ const lf = logHole() && fieldOf(logHole()); if(lf && !rerender) refreshNF(lf); if(lf && AUTO_SOIL && redoxSuggest(lf) && !rerender){ syncRedoxCells(lf); refreshLims(); } saveLogSoon(); if(rerender) renderLog(); else { const f = fieldOf(logHole()), w = checks(f), box = $("logBody").querySelector(".warn");
  if(box && !w.length) box.remove(); else if(w.length){ const html = w.map(x => `<p>⚠ ${esc(x)}</p>`).join(""); if(box) box.innerHTML = html; else $("logBody").insertAdjacentHTML("beforeend", `<div class="warn">${html}</div>`); } } }
function refreshLims(){ const f = fieldOf(logHole());   // update auto values in place (keeps typing focus elsewhere)
  for(const el of $("logBody").querySelectorAll(".lim")){ const l = limOf(f, el.dataset.k); if(l.set) continue;
    el.querySelector('[data-l="v"]').value = l.v; el.querySelector('[data-l="note"]').value = l.note; } }
$("logBody").addEventListener("input", ev => {
  const el = ev.target, it = logHole(); if(!it) return; const f = fieldOf(it);
  const L2 = el.closest(".lim2");
  if(L2 && (el.dataset.l === "v" || el.dataset.l === "note")){ const k = L2.dataset.k; f.lim[k] = {...(f.lim[k] || {}), present: true, set: true, [el.dataset.l]: el.value}; logChanged(false); return; }
  const tr = el.closest(".hzt tr[data-i], .qt tr[data-i]");
  if(tr && el.dataset.z && el.tagName === "INPUT"){ const i = +tr.dataset.i, k = el.dataset.z;
    if(i >= f.hz.length){ if(!el.value.trim()) return; if(f.hz.length >= HZ_MAX){ hzFull(); renderLog(); return; }   // typing in the blank row starts a new horizon
      const last = f.hz[f.hz.length - 1]; f.hz.push({hz: "", top: last ? String(last.bot ?? "") : "0", bot: "", matrix: "", conc: "", depl: "", tex: "", clay: "", frag: "", grade: "", size: "", type: "", cons: "", other: "", sug: ["hz"]});
      f.hz[i][k] = el.value; unSug(f.hz[i], k); logChanged(true); const n = $("logBody").querySelector(`tr[data-i="${i}"] [data-z="${k}"]`); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } return; }
    const z = f.hz[i]; z[k] = el.value; unSug(z, k); el.classList.remove("sug");
    if(k === "conc" || k === "depl"){ z.fixed = z.fixed || []; if(!z.fixed.includes(k)) z.fixed.push(k); }
    if(k === "bot"){ const nx = f.hz[i + 1], sp = $("logBody").querySelector(`.hzt tr[data-i="${i + 1}"] .dep span`); if(nx) nx.top = el.value; if(sp) sp.textContent = el.value; }
    if(k === "top" && i === 0) z.top = el.value;
    refreshLims(); logChanged(false); return; }
  if(el.id === "hzQuick"){ $("qPrev").textContent = el.value.trim() ? previewText(el.value, f) : ""; return; }
  if(el.dataset.m){ meta[el.dataset.m] = el.value; confirmM(el.dataset.m); el.classList.remove("sug"); saveLogSoon(); return; }
  if(el.dataset.f){ f[el.dataset.f] = el.value; if(f.sug) f.sug = f.sug.filter(k => k !== el.dataset.f); el.classList.remove("sug"); saveLogSoon(); return; }
  const card = el.closest(".hcard");
  if(card && el.dataset.z){ const z = f.hz[+card.dataset.i], k = el.dataset.z; z[k] = el.value; unSug(z, k); el.classList.remove("sug");
    if(k === "tex"){ if(isSug(z, "clay") || !z.clay){ z.clay = clayFor(z.tex); if(!z.sug.includes("clay")) z.sug.push("clay"); } logChanged(true); return; }
    if(k === "bot"){ const nx = f.hz[+card.dataset.i + 1]; if(nx && (isSug(nx, "top") || !nx.top)){ nx.top = el.value; const t = card.nextElementSibling && card.nextElementSibling.querySelector('[data-z="top"]'); if(t) t.value = el.value; } }
    refreshLims(); logChanged(false); return; }
  const lim = el.closest(".lim");
  if(lim){ const k = lim.dataset.k, cur = limOf(f, k); f.lim[k] = {v: cur.v, note: cur.note, set: true, [el.dataset.l]: el.value}; f.lim[k][el.dataset.l] = el.value;
    lim.querySelectorAll(".sug").forEach(x => x.classList.remove("sug")); const tag = lim.querySelector(".tag");
    if(tag) tag.outerHTML = `<button type="button" class="btn alt sm" data-a="limauto" title="Go back to the suggested value">Auto</button>`; logChanged(false); }
});
$("logBody").addEventListener("change", ev => {
  const L2 = ev.target.closest && ev.target.closest(".lim2");
  if(L2 && ev.target.dataset.l === "present"){ const f = fieldOf(logHole()), k = L2.dataset.k, o = f.lim[k] || {};
    f.lim[k] = {present: ev.target.checked, v: ev.target.checked ? (o.present ? o.v : "") || "" : "", note: o.note || "", set: true}; logChanged(true);
    if(ev.target.checked){ const d = $("logBody").querySelector(`.lim2[data-k="${k}"] [data-l=v]`); if(d) d.focus(); } return; }
  const qtr = ev.target.closest && ev.target.closest(".qt tr[data-i]");
  if(qtr && ev.target.dataset.q){ const f = fieldOf(logHole()), i = +qtr.dataset.i, el = ev.target, z = f.hz[i];
    let tex = el.dataset.q === "tex" ? el.value : (z ? z.tex : ""), grade = el.dataset.q === "grade" ? el.value : (z ? String(z.grade ?? "") : ""), autoG = false;
    if(!tex){ if(z){ z[el.dataset.q === "tex" ? "tex" : "grade"] = el.value; logChanged(true); } return; }
    if(el.dataset.q === "tex" && (!z || !grade || isSug(z, "grade"))){ grade = commonGrade(f, i, tex); autoG = true; }
    const added = applyPreset(f, i, tex + "|" + grade); if(autoG && !f.hz[i].sug.includes("grade")) f.hz[i].sug.push("grade");
    logChanged(true); if(added){ const b = $("logBody").querySelector(`.qt tr[data-i="${i}"] [data-z=bot]`); if(b) b.focus(); } return; }
  const tr = ev.target.closest && ev.target.closest(".hzt tr[data-i]");
  if(tr){ const it = logHole(), f = fieldOf(it), i = +tr.dataset.i, el = ev.target;
    if(el.dataset.r === "preset"){ if(!el.value) return; const added = applyPreset(f, i, el.value); logChanged(true);
      if(added){ const b = $("logBody").querySelector(`.hzt tr[data-i="${i}"] [data-z=bot]`); if(b) b.focus(); } return; }
    if(el.tagName === "SELECT" && el.dataset.z){ if(i >= f.hz.length) return; const z = f.hz[i], k = el.dataset.z; z[k] = el.value; unSug(z, k);
      if(k === "tex" && (isSug(z, "clay") || !z.clay)){ z.clay = clayFor(z.tex); if(!z.sug.includes("clay")) z.sug.push("clay"); }
      logChanged(true); return; }
    return; } const el = ev.target; if(el.dataset.z === "hz"){ const it = logHole(), f = fieldOf(it), row = el.closest(".hcard, tr[data-i]"); if(!row) return;
  const i = +row.dataset.i, z = f.hz[i]; if(!z) return;
  if(z.tex) applyPreset(f, i, z.tex + "|" + (z.grade ?? "")); else applyDefaults(z, true);   // a name changes the horizon type: refill only the suggested values
  logChanged(true); } });
$("logBody").addEventListener("click", async ev => {
  const it = logHole(); if(!it) return; const f = fieldOf(it);
  const chip = ev.target.closest(".chips button");
  if(chip){ const row = chip.parentElement, key = row.dataset.chip, v = chip.dataset.v, card = chip.closest(".hcard");
    const target = card ? f.hz[+card.dataset.i] : f;
    if(row.dataset.multi){ const cur = String(target[key] || "").split("/").filter(Boolean), has = cur.some(x => x.toLowerCase() === v.toLowerCase());
      target[key] = (has ? cur.filter(x => x.toLowerCase() !== v.toLowerCase()) : (card && isSug(target, key) ? [v] : [...cur, v])).join("/"); }
    else target[key] = String(target[key] || "").toLowerCase() === v.toLowerCase() && !(card && isSug(target, key)) ? "" : v;
    if(!card && f.sug) f.sug = f.sug.filter(k => k !== key);
    if(card){ unSug(target, key);
      if(key === "hz") applyDefaults(target, true);
      if(key === "tex" && (isSug(target, "clay") || !target.clay)){ target.clay = clayFor(target.tex); target.sug = target.sug || []; if(!target.sug.includes("clay")) target.sug.push("clay"); } }
    logChanged(true); return; }
  const b = ev.target.closest("[data-a]"); if(!b) return; const a = b.dataset.a;
  if(a === "exp"){ logExp = +b.dataset.i; renderLog(); const el = $("logBody").querySelector(".hcard"); if(el) el.scrollIntoView({block: "nearest"}); return; }
  if(a === "collapse"){ logExp = -1; renderLog(); return; }
  if(a === "quick"){ quickAdd(); return; }
  if(a === "mic"){ micStart(b); return; }
  if(a === "addhz"){ const last = f.hz[f.hz.length - 1];
    const z = {hz: "", top: last ? String(last.bot ?? "") : "0", bot: "", sug: []}; for(const k of HZ_FIELDS) if(z[k] == null) z[k] = "";
    f.hz.push(z); logExp = f.hz.length - 1; logChanged(true);
    setTimeout(() => { const cards = $("logBody").querySelectorAll(".hcard"); const el = cards[cards.length - 1]; if(el) el.scrollIntoView({block: "nearest", behavior: "smooth"}); }, 30); }
  if(a === "delhz"){ const i = +(b.closest("tr[data-i]") || b.closest(".hcard")).dataset.i; if(f.hz[i] && (f.hz[i].matrix || f.hz[i].depl) && !confirm(`Delete horizon ${f.hz[i].hz || i + 1}?`)) return; f.hz.splice(i, 1); if(f.hz[i]) f.hz[i].top = i ? String(f.hz[i-1].bot ?? "") : "0"; logExp = -1; logChanged(true); }
  if(a === "county"){ const cp = countyProfile(it);
    f.hz = cp.rows.map(r => { const z = {hz: r.horizon, top: String(r.top), bot: String(r.bottom), matrix: "", conc: "", depl: "", tex: "", clay: "", frag: "", grade: "", size: "", type: "", cons: "", other: "", sug: ["hz","top","bot"]};
      applyDefaults(z); z.tex = r.texture; z.clay = clayFor(r.texture) || z.clay; return z; }); logChanged(true); }
  if(a === "copyprev"){ const sel = $("copySrc"), src = holes().find(o => sel && String(o.id) === sel.value) || copySources(it)[0]; if(src) copyHole(it, src); }
  if(a === "limauto"){ delete f.lim[b.closest(".lim").dataset.k]; logChanged(true); }
  if(a === "job"){ openJob(false); return; }
  if(a === "auto"){ autoSite(it); return; }
  if(a === "slope"){ b.disabled = true; b.textContent = "Reading elevation…";
    try { const s = await slopeAt(it.pts[0]); f.slope = s < 1 ? "0-1" : String(Math.round(s)); logChanged(true); note(`Slope from lidar elevation: about ${s.toFixed(1)}% across ~80 ft at the hole`, 4000); }
    catch(e){ b.disabled = false; b.textContent = "From elevation"; note("Couldn't read the elevation here" + (navigator.onLine ? "" : " (no signal)")); } }
});
$("logClose").addEventListener("click", closeLog);
$("logCopy").addEventListener("click", ev => { const b = ev.currentTarget; if(pickSt && pickSt.btn === b){ closePicker(); return; } openPicker(b); });
$("logMode").addEventListener("click", () => { logMode = logMode === "quick" ? "full" : "quick"; $("logBody").scrollTop = 0; renderLog(); });
let logWide = innerWidth >= 600; addEventListener("resize", () => { const w = innerWidth >= 600; if(logId && !$("logDlg").hidden && w !== logWide && !$("logBody").contains(document.activeElement)) renderLog(); logWide = w; });
$("logBody").addEventListener("keydown", ev => { if(ev.target.id === "hzQuick" && ev.key === "Enter"){ ev.preventDefault(); quickAdd(); } });
$("logBody").addEventListener("toggle", ev => { const d = ev.target; if(d.dataset && d.dataset.sec){ if(d.open) logSecs.add(d.dataset.sec); else logSecs.delete(d.dataset.sec); } }, true);
$("logDlg").addEventListener("keydown", ev => { if(ev.key === "Escape"){ if(pickSt){ closePicker(); return; } closeLog(); } });

/* ---- evaluator profile dialog ---- */
const PF = [["company","Company"],["name","Evaluator name"],["addr1","Street address"],["addr2","City, state ZIP"],["phone","Phone"],["cert","Certification #"]];
$("profBody").addEventListener("input", ev => { const k = ev.target.dataset.p; if(k){ profile[k] = ev.target.value; saveProfile(); if(typeof syncSoon === "function") syncSoon(); } });   // Settings screen (settings.js)
$("profClose").addEventListener("click", () => { $("profDlg").hidden = true; if(logId) renderLog(); });

/* ============================ ODH form PDF (vector, Helvetica) ============================ */
const mctx = document.createElement("canvas").getContext("2d");
const tw = (s, size, bold) => { mctx.font = `${bold ? "bold " : ""}${size}px Arial, Helvetica, sans-serif`; return mctx.measureText(s).width; };
const pdfStr = s => "(" + String(s).replace(/[^\x20-\x7e\xa0-\xff]/g, c => ({"–":"-","—":"-","’":"'","‘":"'","“":'"',"”":'"',"±":"\xb1","°":"\xb0"}[c] || "?")).replace(/[\\()]/g, "\\$&") + ")";
function pdfPage(w, h){ const ops = [];
  const P = {w, h, ops,
    text(x, y, s, size = 8, o = {}){ s = String(s ?? ""); if(!s) return; let sz = size; const b = !!o.b;
      if(o.max) while(sz > 5 && tw(s, sz, b) > o.max) sz -= 0.25;
      const wd = tw(s, sz, b), xx = o.align === "c" ? x - wd/2 : o.align === "r" ? x - wd : x;
      ops.push(`BT /${b ? "OF2" : "OF1"} ${sz.toFixed(2)} Tf ${xx.toFixed(2)} ${(h - y).toFixed(2)} Td ${pdfStr(s)} Tj ET`); },
    line(x1, y1, x2, y2, lw = 0.6){ ops.push(`${lw} w ${x1.toFixed(2)} ${(h - y1).toFixed(2)} m ${x2.toFixed(2)} ${(h - y2).toFixed(2)} l S`); },
    rect(x, y, rw, rh, o = {}){ const cmd = `${x.toFixed(2)} ${(h - y - rh).toFixed(2)} ${rw.toFixed(2)} ${rh.toFixed(2)} re`;
      if(o.fill) ops.push(`${o.fill} g ${cmd} f 0 g`); if(o.stroke !== false) ops.push(`${o.lw || 0.6} w ${cmd} S`); },
    image(name, im, x, y, iw, ih){ (P.xo = P.xo || {})[name] = im; ops.push(`q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${x.toFixed(2)} ${(h - y - ih).toFixed(2)} cm /${name} Do Q`); }};
  return P; }
function pdfBytes(pages){   // pages: {w,h,ops} drawn in their own (landscape) coordinates; tmpl = index of an ODH page used as the background
  const objs = [], add = s => { objs.push(s); return objs.length; };
  add("<< /Type /Catalog /Pages 2 0 R >>"); add("PAGES");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const base = objs.length, fix = t => t.replace(/@@(\d+)@@/g, (m, n) => String(base + +n));
  if(pages.some(p => p.tmpl != null)) for(const o of ODH.objs) add(o.stream != null ? `${fix(o.head)}\nstream\n${atob(o.stream)}\nendstream` : fix(o.head));
  const stream = t => add(`<< /Length ${t.length} >>\nstream\n${t}\nendstream`), kids = [];
  const xoDone = new Map();   // pictures used on several pages are stored once
  const xoObj = im => { if(xoDone.has(im)) return xoDone.get(im); const fl = im.flate ? "/Filter /FlateDecode " : "";
    const sm = add(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceGray /BitsPerComponent 8 ${fl}/Length ${im.a.length} >>\nstream\n${im.a}\nendstream`);
    const o = add(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${sm} 0 R ${fl}/Length ${im.rgb.length} >>\nstream\n${im.rgb}\nendstream`);
    xoDone.set(im, o); return o; };
  const xoRes = p => p.xo ? Object.entries(p.xo).map(([n, im]) => `/${n} ${xoObj(im)} 0 R`).join(" ") : "";
  for(const p of pages){
    if(p.img){ const im = add(`<< /Type /XObject /Subtype /Image /Width ${p.img.w} /Height ${p.img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.img.bin.length} >>\nstream\n${p.img.bin}\nendstream`);
      const c = stream(`q ${p.w} 0 0 ${p.h} 0 0 cm /Im1 Do Q` + (p.ops.length ? `\nq 0 G 0 g\n${p.ops.join("\n")}\nQ` : ""));
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /XObject << /Im1 ${im} 0 R ${xoRes(p)} >> /Font << /OF1 3 0 R /OF2 4 0 R >> >> /Contents ${c} 0 R >>`)); continue; }
    const T = p.tmpl != null ? ODH.pages[p.tmpl] : null, rot = T ? T.rotate : 0;
    const body = p.ops.join("\n"), over = rot === 90 ? `q 0 1 -1 0 ${T.mediabox[2]} 0 cm\n0 G 0 g\n${body}\nQ` : `q 0 G 0 g\n${body}\nQ`;
    let contents, mb, res;
    if(T){ const q = stream("q"), c = stream("Q\n" + over); contents = `[${q} 0 R ${T.contents.map(fix).join(" ")} ${c} 0 R]`; mb = T.mediabox.join(" ");
      res = `<< ${fix(T.res)} /Font << ${fix(T.fonts)} /OF1 3 0 R /OF2 4 0 R >>${p.xo ? ` /XObject << ${xoRes(p)} >>` : ""} >>`; }
    else { contents = `${stream(over)} 0 R`; mb = `0 0 ${p.w} ${p.h}`; res = `<< /Font << /OF1 3 0 R /OF2 4 0 R >>${p.xo ? ` /XObject << ${xoRes(p)} >>` : ""} >>`; }
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [${mb}]${rot ? " /Rotate " + rot : ""} /Resources ${res} /Contents ${contents} >>`)); }
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length); for(let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255; return bytes;
}
/* the official ODH form (src/odh-form.pdf, Dec 2006 rev. Sept 2007): positions measured on its front page, landscape points from the top-left */
const ODH_COLS = [18.2, 78.2, 138.2, 194.8, 254.8, 314.8, 374.8, 419.8, 464.8, 519.2, 566.5, 613.8, 670.8, 765.8];
const ODH_ROWS = [293.2, 316.8, 339.8, 363.2, 386.5, 409.8, 433.2, 456.2];
const ODH_LIM = [479.8, 491.2, 502.8, 514.8, 526.2, 537.8];
function formPage(it, hz, part){
  const P = pdfPage(792, 612), f = fieldOf(it), [lat, lon] = llOf(it.pts[0]); P.tmpl = 0;
  const v = (x, line, s, max) => P.text(x, line - 2.2, s, 9, {max});
  const left = [[83.8, meta.county], [95.5, meta.township], [107.2, meta.address], [118.8, meta.address2], [130.2, meta.client], [142.2, meta.appAddr], [153.8, meta.appAddr2],
    [165.2, meta.appPhone], [177.0, meta.parcel], [188.8, String(it.label || "").replace(/^(TH|T\.H\.)\s*/i, "") + (part ? ` (continued)` : "")], [200.2, `${lat.toFixed(6)}, ${lon.toFixed(6)}`]];
  for(const [y, s] of left) v(127, y, s || "", 127);
  const mx = {pit: 131, auger: 167, probe: 216}[f.method]; if(mx) P.text(mx, 208.8, "X", 9, {b: true, align: "c"});
  const mid = [[83.8, f.landuse], [95.5, f.landform], [107.2, f.position], [118.8, f.slope ? String(f.slope).replace(/%$/, "") + "%" : ""], [130.2, f.shape],
    [153.8, f.date], [165.2, profile.company || profile.name], [177.0, profile.company ? profile.name : ""], [188.8, profile.addr1], [200.2, profile.addr2]];
  for(const [y, s] of mid) v(378, y, s || "", 130);
  v(664, 153.8, profile.cert || "", 100); v(560, 200.2, profile.phone || "", 200);
  const X = ODH_COLS, up = s => String(s || "").toUpperCase();
  hz.forEach((z, r) => { const y = ODH_ROWS[r] + 15.2;
    const vals = odhRowVals(z);
    vals.forEach((s, i) => P.text((X[i] + X[i+1])/2, y, s, 9, {align: "c", max: X[i+1] - X[i] - 4}));
    P.text(X[12] + 3, y, z.other || "", 7.5, {max: X[13] - X[12] - 6}); });
  if(!part){
    LIMS.forEach(([k], i) => { const l = limOf(f, k), y = ODH_LIM[i] + 8.8;
      P.text(180.7, y, l.v, 8.5, {align: "c", max: 80}); P.text(226, y, l.note, 7.5, {max: 145}); });
    const words = String(f.remarks || "").split(/\s+/).filter(Boolean); let line = "", ry = ODH_LIM[0] + 8.8, n = 0;
    for(const w of words){ const t = line ? line + " " + w : w; if(tw(t, 7.5) > 380){ P.text(378, ry, line, 7.5); ry += 11.5; line = w; if(++n >= 5) break; } else line = t; }
    if(line && n < 5) P.text(378, ry, line, 7.5);
  }
  return P;
}
const refPage = () => { const P = pdfPage(612, 792); P.tmpl = 1; return P; };
function formPDF(onlyId){
  const list = (onlyId ? holes().filter(h => h.id === onlyId) : holes()).filter(h => h.field && h.field.hz && h.field.hz.length);
  if(!list.length){ note("No test hole has horizons yet — open a hole's soil log and add them first", 4000); return; }
  if(!profile.company && !profile.name && confirm("Your evaluator name, company and certification # go on the form. Fill in your profile now?")){ openProfile(); return; }
  const pages = [];
  for(const h of list){ const hz = h.field.hz; for(let i = 0; i < hz.length; i += 7) pages.push(formPage(h, hz.slice(i, i + 7), i > 0)); }
  const bytes = pdfBytes([...pages, refPage()]);
  save(bytes, fileBase() + "_soil-evaluation.pdf", "application/pdf");
  note(`Soil evaluation form saved — ${list.length} test hole${list.length > 1 ? "s" : ""} + reference page`, 4000);
}
function fieldSummary(it){ const f = it.field; if(!f || !f.hz || !f.hz.length) return "No horizons logged yet";
  const p = limOf(f, "pswt"), r = limOf(f, "restrictive"), b = f.hz[f.hz.length - 1].bot;
  return `${f.hz.length} horizon${f.hz.length > 1 ? "s" : ""} to ${b}" · PSWT ${p.v} · restrictive ${r.v}`; }

/* ============================ workflow modes: 1 Job → 2 Evaluate → 3 Review ("finalize") → 4 Soil map ============================ */
const MODES = ["job", "evaluate", "finalize", "map"];
var finOnly = null;   // office layout: the one test hole whose soil log is docked beside the map (office.js)
const curMode = () => { const m = MODES.includes(meta.mode) ? meta.mode : "map";   // maps made before modes existed open on the Map
  return m === "evaluate" && document.body.classList.contains("office") ? "map" : m; };   // computers have no Evaluate (GPS) step
function applyMode(){ const m = curMode(); document.body.dataset.mode = m;
  for(const b of document.querySelectorAll("#modeBar button, #topBar button[data-mode]")) b.setAttribute("aria-selected", b.dataset.mode === m);
  $("evalBar").hidden = m !== "evaluate"; if(m !== "evaluate") measClear(); if(typeof schedule === "function") schedule();
  if(typeof layoutToolbar === "function") requestAnimationFrame(layoutToolbar);
  if(m !== "finalize" && !$("finView").hidden && !(m === "map" && finOnly != null)) closeFin();
  if(m !== "map" && typeof tool !== "undefined" && tool !== "select" && !(ppOn && tool === "parcel")) setTool("select");
  if(typeof syncPPBar === "function") syncPPBar(); }
function setMode(m){ if(!meta.jobId) meta.jobId = Date.now().toString(36); if(m === "evaluate" && document.body.classList.contains("office")) m = "map"; meta.mode = m; applyMode(); touched();
  if(m !== "job"){ ppPhone = false; $("jobDlg").hidden = true; if(typeof marker !== "undefined") marker = null; }   // the red search dot goes away after Job info (user)   // Job info belongs to the Job info tab (user)   // computers: Job info is the Job info tab's own column
  if(m === "job"){ if(typeof selId !== "undefined" && selId != null){ selId = null; selVtx = -1; if(typeof propsOpenFor !== "undefined") propsOpenFor = null; renderPanel(); schedule(); } if(typeof hidePinMenu === "function") hidePinMenu(); if($("holePop")) $("holePop").hidden = true; if($("pastPop")) $("pastPop").hidden = true; openJob(false); }
  if(m !== "job" && typeof autoLocate === "function") autoLocate();   // the blue dot in Evaluate, Create Map and Review's map
  if(m === "evaluate") note("Site evaluation: Add test hole at each hole, or Add observation for anything else you see", 4000);
  if(m === "finalize") openFin();
  if(m === "map") note("Soil map: draw the map, then Create map → Add map to report.", 5000); }
for(const bar of ["modeBar", "topBar"]) $(bar).addEventListener("click", ev => { const b = ev.target.closest("button[data-mode]"); if(b){ hidePinMenu(); setMode(b.dataset.mode); } });
$("topMenu").addEventListener("click", openFileMenu);
$("evHole").addEventListener("click", askHoleName);   // asks for the name first (pre-filled with the next number), then drops it at the GPS spot
$("tbHole").addEventListener("click", () => askHoleName());   // Create Map toolbar (user, 2026-12-04)
$("tbObs").addEventListener("click", () => { if(reportLocked()){ lockedNote(); return; } openObsPick(); });
/* Private pin (user, 2026-12-04): readings for the evaluator's own records — e.g. points along a marked gas line — dropped at the GPS spot as a
   small black ✕. They show on screen (Evaluate and Create Map, to draw over), never on the finished map, the report map, the legend or an export. */
const PRIV_KEY = KEY + "-privnames";
const privNames = () => { let a = []; try { a = JSON.parse(localStorage.getItem(PRIV_KEY) || "[]"); } catch(e){} const mine = items.filter(i => i.priv).map(i => i.label).reverse();
  return [...new Set([...mine, ...a].filter(Boolean))].slice(0, 8); };
function openPriv(){ if(reportLocked()){ lockedNote(); return; } const L = privNames(); $("prIn").value = L[0] || ""; privChips(); $("privDlg").hidden = false; $("prIn").blur();
  if(!matchMedia("(pointer: coarse)").matches) setTimeout(() => { $("prIn").focus(); $("prIn").select(); }, 30); }
function privChips(){ const v = $("prIn").value.trim().toLowerCase(); $("prList").innerHTML = privNames().map(n => `<button type="button" data-pn="${esc(n)}" aria-pressed="${n.toLowerCase() === v}">${esc(n)}</button>`).join(""); }
$("prList").addEventListener("click", ev => { const b = ev.target.closest("[data-pn]"); if(!b) return; $("prIn").value = b.dataset.pn; privChips(); });
$("prIn").addEventListener("input", privChips);
$("prIn").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); privGo(false); } });
$("prX").addEventListener("click", () => { $("privDlg").hidden = true; });
$("prGo").addEventListener("click", () => privGo(false));
$("prMap").addEventListener("click", () => privGo(true));
function privGo(onMap){ const name = $("prIn").value.trim() || "Private pin"; $("privDlg").hidden = true;
  try { const a = [name, ...JSON.parse(localStorage.getItem(PRIV_KEY) || "[]").filter(x => x.toLowerCase() !== name.toLowerCase())].slice(0, 8); localStorage.setItem(PRIV_KEY, JSON.stringify(a)); } catch(e){}
  const make = (p, fix) => { const before = snap(), it = addPin(p, name, "private", {color: "#111111", shape: "cross", size: 5});
    it.priv = true; it.noLegend = true; if(fix) it.gps = {acc: Math.round(fix.acc*3.28)};
    commit(before); changed(); note(`Private pin “${name}” added${fix ? ` — GPS ±${it.gps.acc} ft` : ""}. Does not show on the finished soil map.`, 3500); };
  if(onMap){ startPlace(`“${name}”`, p => make(p, null)); return; }   // Choose pin location: tap the map (crosshair)
  gpsStart(fix => make(toMerc(fix.lon, fix.lat), fix)); }
$("evPriv").addEventListener("click", openPriv);
$("evObs").addEventListener("click", () => { if(reportLocked()){ lockedNote(); return; } openObsPick(); });
/* Add observation (user, 2026-12-03 night): pick one of your common observations (kept in your evaluator profile — add or remove your own),
   a well, or a pin you just name. No colours or styles here. Then it drops at the GPS spot. */
/* the choices come from the Observations library (lib.js, group "obs": name, symbol, size, colour, legend — user, 2026-12-03 night) */
const obsCommon = () => LIB.filter(s => s.group === "obs");
function openObsPick(){ $("opName").value = ""; renderObsPick(); whereReset("opW"); whereSync("opW"); $("obsPick").hidden = false; }
function renderObsPick(){ const L = obsCommon();
  $("opList").innerHTML = L.map((s, k) => `<button type="button" data-op="${k}">${swatchSVG(s, "pin")}<span>${esc(s.name)}</span></button>`).join("") +
    `<button type="button" class="well" data-op="well"><b>⊗</b> Well</button>`;
  $("opEdit").textContent = "Edit my list"; $("opPinRow").hidden = false; $("opHint").hidden = true; }
function obsDrop(label, type, st){
  if(curMode() === "map" && whereMode("opW") === "xy"){ const c = whereXY("opW"); if(!c) return; $("obsPick").hidden = true; obsMake(toMerc(c.lon, c.lat), null, label, type, st); return; }
  $("obsPick").hidden = true;
  if(curMode() === "map" || whereMode("opW") === "map"){ startPlace(type === "well" ? "the well" : label, p => obsMake(p, null, label, type, st)); return; }   // tap the map (crosshair)
  gpsStart(fix => obsMake(toMerc(fix.lon, fix.lat), fix, label, type, st)); }
function obsMake(p, fix, label, type, st){ { const before = snap(); let it;
    if(type === "well"){ it = {id: nextId++, type: "well", pts: [p], style: styleFor("well"), label: "WELL", legend: ""}; items.push(it); }
    else { it = addPin(p, label, "other", st ? {color: st.color, shape: st.shape || "circle", size: st.size || 8} : {color: "#0a84ff"}); it.obs = {type: label, note: ""};
      if(st){ it.legend = legendOf(st); it.styleId = st.id; if(noLeg(st)) it.noLegend = true; } }
    if(fix) it.gps = {acc: Math.round(fix.acc*3.28)}; selId = it.id;
    { const [sx, sy] = S(p, ext(), resAt(view.z)); if(sx < 40 || sy < 40 || sx > W - 40 || sy > H - 40){ view.cx = p[0]; view.cy = p[1]; } }   // typed coordinates off screen: go there
    commit(before); changed(); note(`${type === "well" ? "Well" : label} added` + (fix ? ` — GPS ±${it.gps.acc} ft` : ""), 3000); } }
$("opList").addEventListener("click", ev => { const b = ev.target.closest("button[data-op]"); if(!b) return; const k = b.dataset.op;
  if(k === "well"){ obsDrop("Well", "well"); return; }
  const s = obsCommon()[+k]; if(s) obsDrop(s.name, "obs", s); });
$("opEdit").addEventListener("click", () => { $("obsPick").hidden = true; openLibrary("obs", openObsPick); });
function opPin(){ const v = $("opName").value.trim(); if(!v){ $("opName").focus(); return; } obsDrop(v, "obs"); }
$("opPin").addEventListener("click", opPin);
$("hnWLon").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); hnAdd(); } });
$("opName").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); opPin(); } });
$("opX").addEventListener("click", () => { $("obsPick").hidden = true; });
let lastAutoOpen = null;   // in Evaluate/Finalize, tapping a test hole opens its form
function modePanelHook(){ applyMode(); if(selId == null) hidePinMenu(); requestAnimationFrame(fitTools); if(typeof officeSel === "function") officeSel(); if(typeof deskRender === "function") deskRender(); }
/* tap a test hole / observation (outside Soil map mode): small box with Open report · Delete; hold & drag moves it */
let pinMenuFor = null;
function showPinMenu(it){ pinMenuFor = it.id; const hole = (it.kind || "hole") === "hole";
  $("hpT").textContent = it.priv ? `${it.label || "Private pin"} · private` : it.label || (hole ? "Test hole" : "Observation"); $("hpOpen").textContent = hole ? "Open report" : "Open"; $("hpOpen").hidden = !!it.priv;
  const pop = $("holePop"); pop.hidden = false;
  const [sx, sy] = S(it.pts[0], ext(), resAt(view.z)), w = pop.offsetWidth, hgt = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, sx - w/2)) + "px";
  pop.style.top = (sy + 14 + hgt < innerHeight - 8 ? sy + 14 : Math.max(8, sy - 40 - hgt)) + "px"; }
function openPinReport(it){ hidePinMenu(); if(it.priv) return; if((it.kind || "hole") === "hole") openLog(it.id); else openObs(it.id); }
function hidePinMenu(){ pinMenuFor = null; const p = $("holePop"); if(p) p.hidden = true; }
$("hpOpen").addEventListener("click", () => { const id = pinMenuFor, it = items.find(i => i.id === id); hidePinMenu(); if(!it) return; if((it.kind || "hole") === "hole") openLog(id); else openObs(id); });
$("hpDel").addEventListener("click", () => { const id = pinMenuFor, it = items.find(i => i.id === id); hidePinMenu(); if(!it) return;
  if(confirm(`Delete ${it.label || "this point"}${holeHasData(it) ? "? Its soil report has data in it, and that will be deleted too." : "?"}`)) deleteItem(id, true); });
$("map").addEventListener("wheel", hidePinMenu, {passive: true});
$("map").addEventListener("pointerdown", hidePinMenu);
// job screen: Done moves a new job on to the site evaluation
$("jobDone").addEventListener("click", () => { if(meta.mode === "job") setMode("evaluate"); });

/* ---- Evaluate: measure (user, 2026-12-03 night) — tap the ruler, then keep tapping points: each leg shows its length and the red
   Stop Measuring button (top centre, under the search bar) shows the total; tap it when you're done ---- */
let meas = null;   // null = off, else {pts: [...]} in map coordinates
function measDist(a, b){ const [lo1, la1] = toLL(a[0], a[1]), [lo2, la2] = toLL(b[0], b[1]), R = 6371008.8, rad = Math.PI/180;
  const h = Math.sin((la2 - la1)*rad/2)**2 + Math.cos(la1*rad)*Math.cos(la2*rad)*Math.sin((lo2 - lo1)*rad/2)**2;
  return 2*R*Math.asin(Math.sqrt(h))/0.3048; }   // feet
const measTxt = ft => ft < 100 ? ft.toFixed(1) + " ft" : Math.round(ft).toLocaleString() + " ft";
/* a hovering stylus (or mouse) after the first point (user, 2026-12-04): a live leg follows it and the total counts it */
const measLine = () => meas.hover && meas.pts.length ? [...meas.pts, meas.hover] : meas.pts;
const measTotal = () => { const P = measLine(); let t = 0; for(let i = 1; i < P.length; i++) t += measDist(P[i-1], P[i]); return t; };
let measHT = 0;
function measHoverAt(p){ if(!meas || !meas.pts.length || meas.done) return; meas.hover = p; scheduleItems(); if(!measHT) measHT = requestAnimationFrame(() => { measHT = 0; if(meas) $("measInfo").textContent = `Total ${measTxt(measTotal())}`; }); }
function measHoverOff(){ if(meas && meas.hover){ meas.hover = null; measBar(); scheduleItems(); } }
function measBar(){ const bar = $("measBar"); if(!meas){ bar.hidden = true; if(typeof fitTools === "function") requestAnimationFrame(fitTools); return; }
  const n = measLine().length; $("measInfo").textContent = n < 2 ? (meas.pts.length ? "Tap the next point · double-tap to end" : "Tap the first point") : `Total ${measTxt(measTotal())}` + (meas.done ? " · tap to measure again" : "");
  bar.hidden = false;
  const se = document.querySelector(".search .sbar"), sr = se && getComputedStyle(document.querySelector(".search")).display !== "none" ? se.getBoundingClientRect() : null;
  const tb = $("topBar"), tr = tb && tb.offsetParent ? tb.getBoundingClientRect() : null;
  bar.style.top = Math.round(Math.max(sr && sr.height ? sr.bottom : 0, tr ? tr.bottom : 0, 4) + 10) + "px";
  // centred over the map (right of the side panel on tablets), never past the screen edge
  const lo = innerWidth >= 820 && !document.body.classList.contains("office") ? 424 : 8, room = innerWidth - lo - 8;
  bar.style.maxWidth = room + "px"; bar.classList.toggle("tight", room < 470);
  bar.style.left = Math.round(lo + Math.max(0, (room - bar.offsetWidth)/2)) + "px";
  if(typeof fitTools === "function") requestAnimationFrame(fitTools); }
function measStart(){ meas = {pts: []}; $("measBtn").setAttribute("aria-pressed", "true"); hidePinMenu(); measBar(); schedule(); }
function measClear(){ if(!meas) return; meas = null; $("measBtn").setAttribute("aria-pressed", "false"); measBar(); schedule(); }
/* a double tap / double click ends the line (user, 2026-12-04): it stays on the map with its total; the next tap starts a new line */
let measT0 = null;
function measTap(p){ if(!meas) return; const now = Date.now(), r = resAt(view.z), last = meas.pts[meas.pts.length - 1];
  if(meas.done){ meas.pts = []; meas.done = false; }
  else if(last && measT0 && now - measT0 < 450 && Math.hypot(p[0] - last[0], p[1] - last[1])/r < 30){ measT0 = null; meas.done = true; meas.hover = null; measBar(); schedule(); return; }
  measT0 = now; meas.pts.push(p); meas.hover = null; measBar(); schedule(); }
function drawMeas(e, r){ if(!meas || !meas.pts.length) return;
  const P = q => [(q[0] - e[0])/r, (e[3] - q[1])/r], S2 = measLine().map(P), hov = !!(meas.hover && meas.pts.length);
  ctx.save(); ctx.setLineDash([]); ctx.lineCap = "round"; ctx.lineJoin = "round";
  if(S2.length > 1){ ctx.beginPath(); S2.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
    ctx.lineWidth = 6; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = "#ffd400"; ctx.stroke(); }
  for(const q of hov ? S2.slice(0, -1) : S2){ ctx.beginPath(); ctx.arc(q[0], q[1], 5.5, 0, Math.PI*2); ctx.fillStyle = "#ffd400"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#000"; ctx.stroke(); }
  ctx.font = "800 14px Figtree, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if(S2.length > 1){ const B = S2[S2.length - 1], t = measTxt(measTotal()), w = ctx.measureText(t).width + 14;   // one label: the overall length, at the last point (user)
    ctx.fillStyle = "rgba(20,16,12,.88)"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(B[0] - w/2, B[1] - 32, w, 21, 10) : ctx.rect(B[0] - w/2, B[1] - 32, w, 21); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(t, B[0], B[1] - 21.5); }
  ctx.textAlign = "start"; ctx.textBaseline = "alphabetic"; ctx.restore(); }
$("measBtn").addEventListener("click", () => { if(meas) measClear(); else measStart(); });
$("measStop").addEventListener("click", measClear);
$("measUndo").addEventListener("click", () => { if(meas && meas.pts.length){ meas.pts.pop(); measBar(); schedule(); } });
addEventListener("resize", () => { if(meas) measBar(); });

/* ---- observations (anything else seen on site): GPS point + type + note ---- */
const OBS_TYPES = ["Well", "Spring", "Tile outlet", "Ditch / swale", "Wet area", "Rock outcrop", "Drainage way", "Other"];
let obsId = null;
function obsPlace(fix){ const before = snap(), p = toMerc(fix.lon, fix.lat), it = addPin(p, "Observation", "other", {color: "#0a84ff"});
  it.gps = {acc: Math.round(fix.acc*3.28)}; it.obs = {type: "", note: ""}; selId = it.id; lastAutoOpen = it.id; commit(before); changed(); openObs(it.id); }
function openObs(id){ obsId = id; const it = items.find(i => i.id === id); if(!it) return; it.obs = it.obs || {type: "", note: ""};
  $("obsBody").innerHTML = `<p class="hint">${it.gps ? "GPS ±" + it.gps.acc + " ft · " : ""}${llOf(it.pts[0]).map(v => v.toFixed(6)).join(", ")}</p>` +
    `<div class="chips" data-chip="obs">${OBS_TYPES.map(t => `<button type="button" data-v="${esc(t)}" aria-pressed="${it.obs.type === t}">${esc(t)}</button>`).join("")}</div>` +
    fld("Note", `<input class="inp" id="obsNote" value="${esc(it.obs.note || "")}" placeholder="e.g. tile outlet into ditch, flowing" autocomplete="off">`);
  $("obsDlg").hidden = false; }
$("obsBody").addEventListener("click", ev => { const b = ev.target.closest("[data-chip=obs] button"); if(!b) return; const it = items.find(i => i.id === obsId); if(!it) return;
  it.obs.type = b.dataset.v; it.label = b.dataset.v === "Other" ? "Observation" : b.dataset.v; for(const x of b.parentElement.children) x.setAttribute("aria-pressed", x === b); touched(); });
$("obsBody").addEventListener("input", ev => { if(ev.target.id !== "obsNote") return; const it = items.find(i => i.id === obsId); if(it){ it.obs.note = ev.target.value; it.legend = ""; saveLogSoon(); } });
$("obsDone").addEventListener("click", () => { $("obsDlg").hidden = true; obsId = null; touched(); });
$("obsDel").addEventListener("click", () => { const id = obsId; $("obsDlg").hidden = true; obsId = null; if(id != null) deleteItem(id); });

/* ---- 3 Review (mode "finalize"; user renamed it): every test hole's report stacked and centred, scroll down for the next hole (user); no summary, map or data page here, as big as the screen allows; tap anything on a page to change it ---- */
const NEED = [["hz","horizon"],["bot","depth"],["matrix","matrix color"],["tex","class"],["clay","% clay"],["frag","% fragments"],["grade","grade"],["size","size"],["type","type"],["cons","consistence"]];
function missingFor(it){ const f = it.field || {hz: []}, out = [];
  if(!f.hz || !f.hz.length) return ["no horizons entered"];
  f.hz.forEach((z, i) => { const miss = NEED.filter(([k]) => z[k] === "" || z[k] == null).map(([, l]) => l); if(miss.length) out.push(`row ${i + 1}: ${miss.join(", ")}`); });
  return out; }
function jobMissing(){ const out = [], need = [["address","property address"],["client","applicant name"],["county","county"],["township","township"],["parcel","lot / parcel #"]];
  for(const [k, l] of need) if(!meta[k]) out.push(l);
  for(const [k, l] of [["name","evaluator name"],["cert","certification #"]]) if(!profile[k]) out.push(l);
  return out; }
const odhRowVals = z => { const up = s => String(s || "").toUpperCase();
  return [z.hz, z.top !== "" || z.bot !== "" ? `${z.top}-${z.bot}` : "", z.matrix, z.conc, z.depl, up(z.tex), z.clay, z.frag, z.grade,
    String(z.size || "").replace(/\bco\b/gi, "Co").replace(/^(\w)/, c => c.toUpperCase()), up(z.type), up(z.cons)]; };
const HZ_LABEL = {hz: "Horizon", bot: "Depth — bottom (in.)", matrix: "Matrix color", conc: "Concentrations", depl: "Depletions", tex: "Class", clay: "Approx. % clay", frag: "Approx. % fragments", grade: "Grade", size: "Size", type: "Type (shape)", cons: "Consistence", other: "Other soil features"};
const NUMK = new Set(["bot", "clay", "frag", "slope"]);
let finS = null, finFields = [], finAt = -1, finTyping = false;
const finView = () => $("finView");
const finOpen = () => !finView().hidden;
/* every editable spot on one front page, in the order Next walks through them (page coordinates = ODH points from the top-left) */
function finPageFields(it, rows, start, cont){
  const f = fieldOf(it), F = [], L = (y, x, w, o) => ({x: x - 3, y: y - 11.5, w, h: 12, tx: x, base: y - 2.2, size: 9, max: w - 6, ...o});
  const hdr = !cont;   // a (continued) page repeats the header for show; Next skips it
  const mF = (k, label, req) => ({label, shared: true, get: () => meta[k] || "", set: v => { meta[k] = v; confirmM(k); }, req, sug: () => !!(meta._auto && meta._auto[k])});
  const pF = (k, label, req) => ({label: label + " (your evaluator profile — every report)", shared: true, get: () => profile[k] || "", set: v => { profile[k] = v; saveProfile(); }, req});
  const fF = (k, label, opts) => ({label, get: () => f[k] ?? "", set: v => { f[k] = v; if(f.sug) f.sug = f.sug.filter(x => x !== k); }, opts, sug: () => (f.sug || []).includes(k)});
  const left = [[83.8, mF("county", "County", 1)], [95.5, mF("township", "Township / Sec.", 1)], [107.2, mF("address", "Property address", 1)], [118.8, mF("address2", "Property address (line 2)")],
    [130.2, mF("client", "Applicant name", 1)], [142.2, mF("appAddr", "Applicant address")], [153.8, mF("appAddr2", "Applicant address (line 2)")], [165.2, mF("appPhone", "Applicant phone #")], [177.0, mF("parcel", "Lot / parcel #", 1)],
    [188.8, {label: "Test hole #", get: () => String(it.label || "").replace(/^(TH|T\.H\.)\s*/i, ""), set: v => { v = String(v).replace(/^(TH|T\.H\.)\s*/i, "").trim(); it.label = v ? "TH " + v : "Test hole"; }, show: v => v + (cont ? " (continued)" : "")}],
    [200.2, {label: "Latitude / longitude", ro: "To change the location, move the test hole on the map (Evaluate → hold and drag it).", get: () => llOf(it.pts[0]).map(n => n.toFixed(6)).join(", ")}]];
  for(const [y, d] of left) F.push({...L(y, 127, 133), ...d, nav: hdr});
  F.push({x: 122, y: 199, w: 125, h: 13, label: "Method", get: () => f.method || "", set: v => { f.method = v; }, opts: ["pit", "auger", "probe"], method: true, nav: hdr});
  const mid = [[83.8, fF("landuse", "Land use / vegetation", landUses())], [95.5, fF("landform", "Landform", LANDFORMS)], [107.2, fF("position", "Position on landform", POSITIONS)],
    [118.8, {...fF("slope", "Percent slope"), show: v => v ? String(v).replace(/%$/, "") + "%" : ""}], [130.2, fF("shape", "Shape of slope", SHAPES)], [153.8, fF("date", "Date")],
    [165.2, pF(profile.company ? "company" : "name", profile.company ? "Evaluator company" : "Evaluator name", !profile.company)], [177.0, profile.company ? pF("name", "Evaluator name", 1) : {label: "Evaluator (2nd line)", ro: "Add a company in your evaluator profile and your name moves to this line.", get: () => ""}],
    [188.8, pF("addr1", "Evaluator address")], [200.2, pF("addr2", "Evaluator address (line 2)")]];
  for(const [y, d] of mid) F.push({...L(y, 378, 136), ...d, nav: hdr});
  F.push({...L(153.8, 664, 106), ...pF("cert", "Certification #", 1), nav: hdr});
  F.push({...L(200.2, 560, 210), ...pF("phone", "Evaluator phone #"), nav: hdr});
  const X = ODH_COLS;
  rows.forEach((z, r) => { const i = start + r, y0 = ODH_ROWS[r], y1 = ODH_ROWS[r + 1], vals = z ? odhRowVals(z) : [];
    FORM_COLS.forEach((c, col) => { const other = c.k === "other";
      F.push({x: X[col], y: y0, w: X[col + 1] - X[col], h: y1 - y0, tx: other ? X[12] + 3 : (X[col] + X[col + 1])/2, base: y0 + 15.2, size: other ? 7.5 : 9, max: X[col + 1] - X[col] - (other ? 6 : 4), align: other ? "" : "c",
        label: `${it.label || "Test hole"} · row ${i + 1} · ${HZ_LABEL[c.k]}`, row: i, k: c.k, req: !!z && NEED.some(([k]) => k === c.k),
        get: () => { const zz = f.hz[i]; return zz ? String(zz[c.k] ?? "") : ""; }, text: () => { const zz = f.hz[i]; return zz ? (c.k === "other" ? zz.other || "" : odhRowVals(zz)[col]) : ""; },
        set: v => finSetHz(f, i, c.k, v), opts: c.opts && c.opts.length ? [...(c.none ? [["", "none"]] : []), ...c.opts.map(o => [o, showV(c, o)])] : null, nav: true,
        // Review (user, 2026-12-04): the depth list starts from the horizon's top (0 on the first row), the same as the soil log in Evaluate
        depthOpts: c.depth ? () => { const z = f.hz[i], top = i < f.hz.length ? (i ? numOr(f.hz[i - 1].bot) : numOr(z.top)) : (f.hz.length ? numOr(f.hz[f.hz.length - 1].bot) : 0), t0 = Math.floor(top ?? 0);
          return Array.from({length: 72}, (_, k) => String(t0 + 1 + k)); } : null}); }); });
  if(!cont){
    LIMS.forEach(([k, name], r) => { const y0 = ODH_LIM[r], y1 = ODH_LIM[r + 1];
      F.push({x: 139, y: y0, w: 85, h: y1 - y0, tx: 180.7, base: y0 + 8.8, size: 8.5, max: 80, align: "c", label: name + " — depth to (in.)", numeric: true,
        get: () => { const l = limOf(f, k); return l.blank ? "" : l.v; }, text: () => limOf(f, k).v, na: () => limOf(f, k).blank, set: v => { f.lim[k] = {...(f.lim[k] || {}), v: String(v).trim(), set: true}; }, nav: true});
      F.push({x: 224, y: y0, w: 150, h: y1 - y0, tx: 226, base: y0 + 8.8, size: 7.5, max: 145, label: name + " — descriptive notes",
        get: () => (f.lim[k] || {}).note || "", set: v => { f.lim[k] = {...(f.lim[k] || {}), note: v, set: true}; }, nav: true}); });
    F.push({x: 375, y: ODH_LIM[0], w: 391, h: ODH_LIM[5] - ODH_LIM[0], tx: 378, base: ODH_LIM[0] + 8.8, size: 7.5, max: 380, remarks: true, label: "Remarks / risk factors",
      get: () => f.remarks || "", set: v => { f.remarks = v; }, nav: true}); }
  return F; }
function finSetHz(f, i, k, v){
  if(i >= f.hz.length){ if(v === "") return; if(f.hz.length >= HZ_MAX){ hzFull(); return; } const last = f.hz[f.hz.length - 1], z = {top: last ? String(last.bot ?? "") : "0", sug: []}; for(const kk of HZ_FIELDS) if(z[kk] == null) z[kk] = ""; f.hz.push(z); }
  const z = f.hz[i]; z[k] = v; if(z.sug) z.sug = z.sug.filter(x => x !== k);
  if(k === "bot"){ const nx = f.hz[i + 1]; if(nx) nx.top = v; } }
function remarkLines(s){ const words = String(s || "").split(/\s+/).filter(Boolean), out = []; let line = "";
  for(const w of words){ const t = line ? line + " " + w : w; if(tw(t, 7.5) > 380){ out.push(line); line = w; if(out.length >= 5) return out; } else line = t; }
  if(line && out.length < 5) out.push(line); return out; }
function fitSize(s, size, max){ let sz = size; if(max) while(sz > 5 && tw(s, sz) > max) sz -= 0.25; return sz; }
function finFieldHTML(F, n){ const raw = F.get(), shown = F.text ? F.text() : F.show ? F.show(raw) : raw, miss = F.req && raw === "";
  let inner = "";
  if(F.method) inner = ({pit: 131, auger: 167, probe: 216}[raw] ? `<span class="t b" style="left:${({pit: 131, auger: 167, probe: 216}[raw]) - F.x - 3}px;top:${208.8 - F.y - 9*0.8}px;font-size:9px">X</span>` : "");
  else if(F.remarks) inner = remarkLines(raw).map((l, k) => `<span class="t" style="left:${F.tx - F.x}px;top:${F.base + k*11.5 - F.y - F.size*0.8}px;font-size:${F.size}px">${esc(l)}</span>`).join("");
  else if(shown !== ""){ const sz = fitSize(String(shown), F.size, F.max);
    inner = `<span class="t${F.align === "c" ? " c" : ""}${F.na && F.na() ? " na" : ""}" style="left:${F.tx - F.x}px;top:${F.base - F.y - sz*0.8}px;font-size:${sz}px">${esc(shown)}</span>`; }
  return `<button type="button" class="ff${miss ? " miss" : ""}${F.sug && F.sug() ? " sug" : ""}${F.ro ? " ro" : ""}${n === finAt ? " on" : ""}" data-n="${n}" style="left:${F.x}px;top:${F.y}px;width:${F.w}px;height:${F.h}px" aria-label="${esc(F.label)}">${inner}</button>`; }
function finFit(){ const b = $("finPages"), w = Math.min(b.clientWidth - 16, 1100), h = b.clientHeight - 44;   // one whole page fits on screen (user, 2026-12-04)
  return Math.max(0.3, Math.min(w/792, h > 200 ? h/612 : w/792)); }
let finMapURLs = [];
async function renderFin(keepScroll = true){
  const box = $("finPages"), st = [box.scrollLeft, box.scrollTop];
  if(finS == null) finS = finFit();
  const hs = finOnly != null ? holes().filter(h => h.id === finOnly) : holes(); finFields = []; let h = `<div class="finstack">`;
  if(!hs.length) h += `<div class="fincard">No test holes yet — go back to <b>Evaluate</b> and shoot one.</div>`;
  for(const it of hs){ const f = fieldOf(it), list = f.hz.length >= HZ_MAX ? f.hz.slice() : [...f.hz, null], pages = [];   // no blank row past the 7th horizon
    for(let i = 0; i < list.length; i += 7) pages.push([i, list.slice(i, i + 7)]);
    pages.forEach(([start, rows], p) => {
      h += `<div class="fincap"><b>${esc(it.label || "Test hole")}</b>${pages.length > 1 ? `<span>page ${p + 1} of ${pages.length}</span>` : ""}</div>`;
      const Fs = finPageFields(it, rows, start, p > 0);
      h += `<div class="fpg" style="width:${792*finS}px;height:${612*finS}px"><div class="fin" style="transform:scale(${finS})"><img src="odh-p1.png" alt="" draggable="false">`;
      for(const F of Fs){ const n = finFields.length; F.hole = it.id; finFields.push(F); h += finFieldHTML(F, n); }
      if(reportLocked()) h += signedOverlayHTML();
      h += `</div></div>`; }); }
  if(finOnly == null){ for(const u of finMapURLs) URL.revokeObjectURL(u); finMapURLs = [];   // the report's maps follow the test holes (user)
    (await allMaps()).forEach((m, i) => { const u = URL.createObjectURL(new Blob([m.jpg], {type: "image/jpeg"})); finMapURLs.push(u);
      h += `<div class="fincap"><b>Soil map ${i + 1}</b></div><div class="fpg img" style="width:${792*finS}px"><img src="${u}" alt="Soil map ${i + 1}" draggable="false" style="width:100%;display:block"></div>`; }); }
  box.innerHTML = h + `</div>`; if(typeof renderSignBar === "function") renderSignBar();
  if(keepScroll){ box.scrollLeft = st[0]; box.scrollTop = st[1]; } }
function finScale(s, ax, ay){   // zoom around a point of the page area (client coords)
  const box = $("finPages"), r = box.getBoundingClientRect(), old = finS; s = Math.max(0.3, Math.min(4, s)); if(Math.abs(s - old) < 1e-3) return;
  const px = (ax ?? r.left + r.width/2) - r.left, py = (ay ?? r.top + r.height/2) - r.top, cx = box.scrollLeft + px, cy = box.scrollTop + py;
  finS = s; for(const pg of box.querySelectorAll(".fpg")){ pg.style.width = 792*s + "px"; if(!pg.classList.contains("img")) pg.style.height = 612*s + "px"; const inr = pg.firstElementChild; if(inr.classList.contains("fin")) inr.style.transform = `scale(${s})`; }
  box.scrollLeft = cx*s/old - px; box.scrollTop = cy*s/old - py; }
function openFin(){ if(typeof dockReset === "function") dockReset(); finView().hidden = false; placeFin(); finS = null; finAt = -1; renderFin(false).then(() => { $("finPages").scrollTop = 0; }); }
function closeFin(){ feClose(); finView().hidden = true; if(typeof dockReset === "function") dockReset(); }
function placeFin(){ const v = finView(), tb = $("topBar"), wideNow = matchMedia("(min-width: 820px)").matches;
  /* Review (user, 2026-12-03 night): the report gets the whole screen — on tablets only the stage buttons stay, top left (no side panel, no search) */
  const office = document.body.classList.contains("office"), mb = $("modeBar");
  v.style.top = "0px"; v.style.left = "0px";   // Review takes the whole screen, no header bar (user, 2026-12-04)
  /* Sign & finalize open (user, 2026-12-04): its list of what's missing sits beside the report, not over it */
  const sd = $("signDlg"); if(wideNow && sd && !sd.hidden){ const r = sd.querySelector(".dbox").getBoundingClientRect(); if(r.width && r.right < innerWidth - 300){ v.style.left = Math.round(r.right + 10) + "px"; v.style.top = "0px"; } } }
$("finX").addEventListener("click", () => { closePicker(); closeKeypad(); setMode("map"); });
function finRefit(){ if(!finOpen()) return; placeFin(); finS = null; renderFin(false); }
addEventListener("resize", () => { if(finOpen()){ const fitWas = finS != null && Math.abs(finS - finFit.last) < 0.01; placeFin(); if(fitWas || finS == null) finScale(finFit()); finFit.last = finFit(); feDock(); } });
/* ---- the editor docked at the bottom: label, a box to type in, and the usual choices; ‹ › walk the page ---- */
function feOpen(n, typeIt){ const F = finFields[n]; if(!F) return; closePicker(); closeKeypad();
  if(reportLocked()){ finMsg(`Report ${repName(meta.report)} is signed and locked. Tap Unlock to edit (top) to change it.`); return; }
  if(F.ro){ finMsg(F.ro); return; }
  finAt = n; for(const b of $("finPages").querySelectorAll(".ff.on")) b.classList.remove("on"); const el = finEl(n); if(el) el.classList.add("on");
  /* Review (user, 2026-12-04): a cell with choices opens the same small dropdown as the soil log; a number opens the small keypad */
  const fOpts = F.depthOpts ? F.depthOpts() : F.k === "hz" ? hzQuick() : F.opts;
  if(el && !typeIt && !F.remarks && fOpts && fOpts.length && !F.method){ $("finEd").hidden = true; finPad(); const cur = F.get(), o = fOpts.map(x => Array.isArray(x) ? x : [x, x]);
    const its = [...(o.some(([v]) => v === "") ? [] : [{v: "", l: "—"}]), ...(cur && !o.some(([v]) => v === cur) ? [{v: cur, l: cur}] : []), ...o.map(([v, l]) => ({v, l: l === "" ? "—" : l})), ...(F.k === "hz" ? [{v: "__build", l: "Build…"}] : []), {v: "__other", l: F.depthOpts ? "other…" : "type…"}];
    requestAnimationFrame(() => { finShow(n); requestAnimationFrame(() => placePicker(el, its, cur, {kind: "fin", n, body: $("finPages")})); }); return; }
  if(el && !F.remarks && (NUMK.has(F.k) || F.numeric || F.label === "Percent slope") && matchMedia("(pointer: coarse)").matches){   // also from "other…" in a list $("finEd").hidden = true; finPad();
    requestAnimationFrame(() => { finShow(n); requestAnimationFrame(() => openKeypad(el, {title: F.label, value: F.get() === "NA" ? "" : F.get(), na: !!F.numeric, gt: !!F.numeric}, v => { finAt = n; feSet(v, true).then(() => F.numeric ? feClose() : feStep(1)); }, () => feClose())); }); return; }
  const ed = $("finEd"); ed.hidden = false; $("feLbl").textContent = F.label;
  const ta = $("feTa"), inp = $("feIn"), v = F.get();
  ta.hidden = !F.remarks; inp.hidden = !!F.remarks; const box = F.remarks ? ta : inp; box.value = v;
  inp.inputMode = NUMK.has(F.k) || F.numeric || (F.label === "Percent slope") ? "decimal" : "text"; inp.placeholder = F.numeric ? "N/A" : "";
  $("feDelRow").hidden = !(F.row != null && F.row < fieldOf(items.find(i => i.id === F.hole)).hz.length);
  const o = F.opts && F.opts.length ? F.opts.map(x => Array.isArray(x) ? x : [x, x]) : null;
  $("feOpts").innerHTML = o ? o.map(([val, l]) => `<button type="button" data-v="${esc(val)}" aria-pressed="${val !== "" && val === v}">${esc(l)}</button>`).join("") : "";
  $("feOpts").hidden = !o;
  feDock();
  // menus: no keyboard until the box is tapped; typed fields: keyboard straight away
  if(!o || F.method) { if(!o){ box.focus({preventScroll: true}); if(box.select) box.select(); } } else if(document.activeElement === inp || document.activeElement === ta) document.activeElement.blur();
  const sel = $("feOpts").querySelector('[aria-pressed="true"]'); if(sel) sel.scrollIntoView({block: "nearest", inline: "center"});
  requestAnimationFrame(() => finShow(n)); }
const finEl = n => $("finPages").querySelector(`.ff[data-n="${n}"]`);
function finShow(n){ const el = finEl(n), box = $("finPages"); if(!el) return; const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), ed = $("finEd").hidden ? 0 : $("finEd").getBoundingClientRect().height;
  const bottom = Math.min(b.bottom, innerHeight - ed - (finEd.kb || 0)) - 8;
  if(r.bottom > bottom) box.scrollTop += r.bottom - bottom; else if(r.top < b.top + 8) box.scrollTop -= b.top + 8 - r.top;
  if(r.right > b.right - 8) box.scrollLeft += Math.min(r.right - b.right + 8, r.left - b.left - 8); else if(r.left < b.left + 8) box.scrollLeft -= b.left + 8 - r.left; }
function feClose(){ $("finEd").hidden = true; finAt = -1; for(const b of $("finPages").querySelectorAll(".ff.on")) b.classList.remove("on"); const a = document.activeElement; if(a && a.closest && a.closest("#finEd")) a.blur(); finPad(); }
function feDock(){ const ed = $("finEd"); if(ed.hidden) return finPad(); const vv = window.visualViewport, kb = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0; finEd.kb = kb;
  ed.style.bottom = kb + "px"; const v = finView().getBoundingClientRect(); ed.style.left = v.left + "px"; finPad(); }
function finPad(){ const ed = $("finEd"); $("finPages").style.paddingBottom = (ed.hidden ? 16 : ed.getBoundingClientRect().height + (finEd.kb || 0) + 16) + "px"; }
if(window.visualViewport) for(const e of ["resize", "scroll"]) visualViewport.addEventListener(e, () => { if(!$("finEd").hidden){ feDock(); if(finAt >= 0) finShow(finAt); } });
function feStep(d){ let n = finAt; do n += d; while(finFields[n] && (finFields[n].nav === false || finFields[n].ro)); if(finFields[n]) feOpen(n); else feClose(); }
function feSet(v, rerender){ const F = finFields[finAt]; if(!F || !F.set) return; const hole = items.find(i => i.id === F.hole); const nRows = hole ? fieldOf(hole).hz.length : 0;
  F.set(v); saveLogSoon();
  const grew = hole && fieldOf(hole).hz.length !== nRows;
  if(rerender || grew){ const at = finAt; return renderFin().then(() => { finAt = at; const el = finEl(at); if(el) el.classList.add("on"); }); }
  finFields.forEach((G, n) => { if(n !== finAt && !(G.label === F.label && (G.shared || G.hole === F.hole))) return;
    const el = finEl(n); if(el){ const tmp = document.createElement("div"); tmp.innerHTML = finFieldHTML(G, n); el.replaceWith(tmp.firstElementChild); } });
  return Promise.resolve(); }
function finMsg(t){ const m = $("finMsg"), bar = $("finBar"); m.textContent = t; m.hidden = false;
  m.style.top = (bar && !bar.hidden ? bar.offsetHeight + 8 : matchMedia("(min-width: 820px)").matches ? 72 : 10) + "px";   /* never under the Signed bar or the search bar */ clearTimeout(finMsg.t); finMsg.t = setTimeout(() => m.hidden = true, 4500); }
$("finPages").addEventListener("click", ev => { const b = ev.target.closest(".ff"); if(b){ const n = +b.dataset.n; if(n === finAt && !$("finEd").hidden){ const F = finFields[n]; if(F.opts && !F.method) { $("feIn").focus(); } return; } feOpen(n); return; }
  const o = ev.target.closest("[data-fo]"); if(o) openObs(+o.dataset.fo); });
$("feIn").addEventListener("input", () => { feSet($("feIn").value); });
$("feTa").addEventListener("input", () => { feSet($("feTa").value); });
$("feIn").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); feSet($("feIn").value.trim(), true).then(() => feStep(1)); } else if(ev.key === "Escape") feClose(); });
$("feOpts").addEventListener("click", ev => { const b = ev.target.closest("button[data-v]"); if(!b) return; $("feIn").value = b.dataset.v; feSet(b.dataset.v, true).then(() => feStep(1)); });
$("fePrev").addEventListener("click", () => feSet(($("feTa").hidden ? $("feIn") : $("feTa")).value.trim(), true).then(() => feStep(-1)));
$("feNext").addEventListener("click", () => feSet(($("feTa").hidden ? $("feIn") : $("feTa")).value.trim(), true).then(() => feStep(1)));
$("feDone").addEventListener("click", () => { feSet(($("feTa").hidden ? $("feIn") : $("feTa")).value.trim(), true).then(feClose); });
$("feDelRow").addEventListener("click", () => { const F = finFields[finAt], it = F && items.find(i => i.id === F.hole); if(!it) return; const f = fieldOf(it), i = F.row;
  if(!confirm(`Delete row ${i + 1} of ${it.label || "this test hole"}?`)) return;
  f.hz.splice(i, 1); if(f.hz[i]) f.hz[i].top = i ? String(f.hz[i - 1].bot ?? "") : (f.hz[i].top || "0"); feClose(); saveLogSoon(); renderFin(); });
// pinch to zoom the pages (two fingers); one finger scrolls as usual
{ let pz = null; const box = $("finPages"), d = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), mid = t => [(t[0].clientX + t[1].clientX)/2, (t[0].clientY + t[1].clientY)/2];
  box.addEventListener("touchstart", ev => { if(ev.touches.length === 2){ pz = {d: d(ev.touches), s: finS}; } }, {passive: true});
  box.addEventListener("touchmove", ev => { if(pz && ev.touches.length === 2){ ev.preventDefault(); const [mx, my] = mid(ev.touches); finScale(pz.s*d(ev.touches)/pz.d, mx, my); } }, {passive: false});
  box.addEventListener("touchend", ev => { if(ev.touches.length < 2) pz = null; });
  box.addEventListener("wheel", ev => { if(ev.ctrlKey){ ev.preventDefault(); finScale(finS*Math.exp(-ev.deltaY/300), ev.clientX, ev.clientY); } }, {passive: false}); }
// coming back from the job screen, profile, a soil log or an observation refreshes the pages
for(const id of ["logClose", "jobDone", "profClose", "obsDone", "obsDel"]) $(id).addEventListener("click", () => { if(finOpen()) setTimeout(() => renderFin(), 0); });

/* ---- 4 Soil map: keep the finished map with the job, then one report = forms, map, ODH data page ---- */
const mapKey = () => "rmap:" + (meta.jobId || "job");
/* more than one map in the report (user, 2026-12-03 night): map 1 is kept as before (rmap:<jobId>, synced as the job's map); maps 2, 3…
   are kept like job files (meta.docs entries with kind "map" + size, bytes in doc:<jobId>:<id>, backed up with the files) */
const extraMaps = () => (meta.docs || []).filter(d => d.kind === "map");
const map1 = async () => meta.map1Off ? null : await IDB.get(mapKey(), Infinity);   // map 1 can be deleted (map1Off syncs with the job)
async function mapCount(){ return (await map1() ? 1 : 0) + extraMaps().length; }
async function allMaps(){ const out = [], m = await map1(); if(m) out.push(m);
  for(const d of extraMaps()){ const b = await docBytes(d); if(b) out.push({jpg: b, w: d.w, h: d.h, pw: d.pw, ph: d.ph, view: d.view}); } return out; }
/* put a finished map into a slot: 1 = the job's map (rmap), 2… = extra maps kept like job files; `dims` also carries the view it was made from */
async function saveMapSlot(slot, jpg, dims){
  if(slot === 1){ await IDB.put(mapKey(), {jpg, ...dims}); meta.map1Off = false; meta.mapSaved = new Date().toLocaleString(); touched(); if(typeof jobsMarkMap === "function") await jobsMarkMap(Date.now()); return; }
  const ex = extraMaps(), old = ex[slot - 2], id = old ? old.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if(await IDB.put(`doc:${meta.jobId}:${id}`, {bytes: jpg}) === false) throw new Error("Couldn't save the map on this device");
  const ent = {id, name: `Soil map ${slot}.jpg`, type: "image/jpeg", size: jpg.length, at: Date.now(), kind: "map", ...dims};
  meta.docs = old ? (meta.docs || []).map(d => d.id === id ? ent : d) : [...(meta.docs || []), ent];
  meta.mapSaved = new Date().toLocaleString(); touched(); jobLastSaved = ""; await jobsSaveCurrent(); if(typeof docMark === "function") await docMark("docDirty", id); }
async function canvasJpg(canvas, L){ const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.9));
  return {jpg: new Uint8Array(await blob.arrayBuffer()), dims: {w: canvas.width, h: canvas.height, pw: L.pw*72, ph: L.ph*72, view: {page: PV.page, c: PV.c ? [...PV.c] : null, scale: PV.scale}}}; }
async function keepMapForReport(canvas, L, add){ const {jpg, dims} = await canvasJpg(canvas, L), n = await mapCount();
  const slot = add || !n ? n + 1 : n; await saveMapSlot(n ? slot : 1, jpg, dims); return n ? slot : 1; }
/* the maps already in the report, as little pictures under the button (user, 2026-12-03 night): tap one to change it (the preview goes back
   to that map's view; the button then reads Update map N), move it up / down, or delete it */
let pvThumbURLs = [], pvEdit = 0;   // pvEdit: the map being changed (0 = adding a new one)
async function pvRepLabels(){ const n = await mapCount(); if(pvEdit > n) pvEdit = 0;
  $("pvRep").textContent = pvEdit ? `Update map ${pvEdit}` : n ? "Add another map" : "Add map to report"; $("pvRepl").hidden = !pvEdit; $("pvRepl").textContent = "Cancel";
  pvMapList(); }
async function pvMapList(){ const box = $("pvMaps"); if(!box) return; for(const u of pvThumbURLs) URL.revokeObjectURL(u); pvThumbURLs = [];
  const maps = await allMaps(); if(!maps.length){ box.innerHTML = ""; box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<b class="pvmh">Maps in the report — tap one to change it</b>` + maps.map((m, i) => { const u = URL.createObjectURL(new Blob([m.jpg], {type: "image/jpeg"})); pvThumbURLs.push(u);
    return `<div class="pvm${pvEdit === i + 1 ? " on" : ""}"><button type="button" class="pvmpick" data-medit="${i + 1}" aria-label="Change map ${i + 1}"><img src="${u}" alt=""><span>Map ${i + 1}${pvEdit === i + 1 ? " — changing" : ""}</span></button>` +
      `<span class="pvmord"><button type="button" class="jbtn" data-mup="${i + 1}" aria-label="Move map ${i + 1} up" title="Move up"${i ? "" : " disabled"}>▲</button><button type="button" class="jbtn" data-mdn="${i + 1}" aria-label="Move map ${i + 1} down" title="Move down"${i < maps.length - 1 ? "" : " disabled"}>▼</button></span>` +
      `<button type="button" class="jbtn del" data-mdel="${i + 1}" aria-label="Delete map ${i + 1}" title="Delete map ${i + 1}">${JICON.del}</button></div>`; }).join(""); }
async function pvKeep(){ const b = $("pvRep"); b.disabled = true; $("pvMsg").textContent = "Saving the map into the report…";
  try { if(!meta.jobId) meta.jobId = Date.now().toString(36); const {canvas, L} = await makeSheet(pvFrame(), m => $("pvMsg").textContent = m), {jpg, dims} = await canvasJpg(canvas, L);
    const n = await mapCount(), slot = pvEdit || n + 1; await saveMapSlot(n ? slot : 1, jpg, dims); const tot = await mapCount();
    $("pvMsg").innerHTML = `<span class="ok">Map ${n ? slot : 1} ${pvEdit ? "updated" : "added to the report"} (${tot} map${tot > 1 ? "s" : ""} in all — they show in Review after the test holes).</span>`; pvEdit = 0; }
  catch(e){ $("pvMsg").innerHTML = `<span class="bad">${esc(e.message || "Couldn't make the map")}</span>`; } finally { b.disabled = false; pvRepLabels(); } }
async function pvEditMap(slot){ const m = (await allMaps())[slot - 1]; if(!m) return; pvEdit = slot;
  const v = m.view; if(v && v.c){ if(v.page && PAGES[v.page]){ PV.page = v.page; $("pvPage").value = v.page; } PV.c = [...v.c]; if(v.scale) PV.scale = v.scale; PV.dirty = true; pvLoad(); }
  $("pvMsg").textContent = v && v.c ? `Changing map ${slot}: the preview is back where it was made. Move or zoom it, then tap Update map ${slot}.` : `Changing map ${slot}: set up the view, then tap Update map ${slot}.`;
  pvRepLabels(); }
async function pvMoveMap(slot, by){ const maps = await allMaps(), j = slot - 1 + by; if(j < 0 || j >= maps.length) return;
  const A = maps[slot - 1], B = maps[j], dims = m => ({w: m.w, h: m.h, pw: m.pw, ph: m.ph, view: m.view});
  await saveMapSlot(slot, B.jpg, dims(B)); await saveMapSlot(j + 1, A.jpg, dims(A)); if(pvEdit === slot) pvEdit = j + 1; else if(pvEdit === j + 1) pvEdit = slot;
  $("pvMsg").innerHTML = `<span class="ok">Map moved to number ${j + 1}.</span>`; pvRepLabels(); }
async function pvDelMap(slot){ if(!confirm(`Delete map ${slot} from the report?`)) return;
  const ex = extraMaps();
  if(slot === 1 && await map1()){
    if(ex.length){ const d = ex[0], bytes = await docBytes(d); if(bytes) await saveMapSlot(1, bytes, {w: d.w, h: d.h, pw: d.pw, ph: d.ph}); await pvDropExtra(d); }   // map 2 moves up
    else { await IDB.del(mapKey()); meta.map1Off = true; touched(); jobLastSaved = ""; await jobsSaveCurrent(); } }
  else { const d = ex[slot - ((await map1()) ? 2 : 1)]; if(d) await pvDropExtra(d); }
  $("pvMsg").innerHTML = `<span class="ok">Map ${slot} deleted.</span>`; pvRepLabels(); }
async function pvDropExtra(d){ meta.docs = (meta.docs || []).filter(x => x.id !== d.id); await IDB.del(`doc:${meta.jobId}:${d.id}`); touched(); jobLastSaved = ""; await jobsSaveCurrent(); if(typeof docMark === "function") await docMark("docGone", d.id); }
$("pvRep").addEventListener("click", () => pvKeep());
$("pvRepl").addEventListener("click", () => { pvEdit = 0; $("pvMsg").textContent = ""; pvRepLabels(); });   // Cancel changing a map
$("pvMaps").addEventListener("click", ev => { const t = ev.target.closest("button"); if(!t) return;
  if(t.dataset.medit) pvEditMap(+t.dataset.medit); if(t.dataset.mup) pvMoveMap(+t.dataset.mup, -1); if(t.dataset.mdn) pvMoveMap(+t.dataset.mdn, 1);
  if(t.dataset.mdel){ pvEdit = 0; pvDelMap(+t.dataset.mdel); } });
/* the whole report's pages: one front page per test hole (7 horizons each), the soil map picture, ODH's data page last */
async function reportPages(){
  const list = holes().filter(h => h.field && h.field.hz && h.field.hz.length), maps = await allMaps(), pages = [];
  for(const h of list){ const hz = h.field.hz; for(let i = 0; i < hz.length; i += 7){ const P = formPage(h, hz.slice(i, i + 7), i > 0); P.form = true; pages.push(P); } }
  for(const m of maps){ let bin = ""; for(let i = 0; i < m.jpg.length; i += 0x8000) bin += String.fromCharCode.apply(null, m.jpg.subarray(i, i + 0x8000));
    const P = pdfPage(Math.round(m.pw), Math.round(m.ph)); P.img = {bin, w: m.w, h: m.h}; pages.push(P); }
  pages.push(refPage());
  return {pages, holes: list.length, map: maps.length > 0, maps: maps.length}; }
async function fullReport(){
  if(typeof reportLocked === "function" && reportLocked()){ downloadSigned(meta.report.rev); return; }   // signed: the signed PDF is the report
  const list = holes().filter(h => h.field && h.field.hz && h.field.hz.length);
  if(!list.length){ note("No test hole has horizons yet", 3500); return; }
  const m = await mapCount();
  if(!m && !confirm("No soil map has been saved for this job yet (Create Map tab → Create map button → Add map to report). Make the report without the map?")) return;
  const r = await reportPages();
  save(pdfBytes(r.pages), fileBase() + "_soil_report.pdf", "application/pdf");
  note(`Report saved (not signed yet): ${r.holes} test hole form${r.holes > 1 ? "s" : ""}${r.maps ? `, ${r.maps} soil map${r.maps > 1 ? "s" : ""}` : ""}, data page`, 4000); }
