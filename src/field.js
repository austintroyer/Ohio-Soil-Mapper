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
function saveProfile(){ try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch(e){} }

/* ---- helpers ---- */
const hzClass = name => { const h = String(name || "").replace(/\d/g, "").replace(/'/g, "");
  if(/^A[pb]?$/.test(h)) return "A"; if(["AB","BA","BE","E"].includes(h)) return "BE"; if(/x/.test(h)) return "Bx";
  if(h === "Btg" || h === "Bg") return "Btg"; if(h === "BC" || h === "BCt") return "BC"; if(/^Bt?/.test(h) && h[0] === "B") return "Bt"; if(h[0] === "C") return "C"; return ""; };
const chromaOf = c => { const m = /\/(\d+)\s*$/.exec(c || ""); return m ? +m[1] : null; };
const numOr = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };
const holes = () => items.filter(i => i.type === "pin" && (i.kind || "hole") === "hole");
function newField(){ return {date: new Date().toLocaleDateString("en-US", {month: "numeric", day: "numeric", year: "2-digit"}), method: "auger", landuse: "", landform: "Upland", position: "", slope: "", shape: "Linear", hz: [], lim: {}, remarks: ""}; }
function fieldOf(it){ if(!it.field) it.field = newField(); const f = it.field; f.hz = f.hz || []; f.lim = f.lim || {}; return f; }
const isSug = (z, k) => (z.sug || []).includes(k);
const unSug = (z, k) => { if(z.sug) z.sug = z.sug.filter(x => x !== k); };

function defaultsFor(name){ const d = FD.horizonDefaults[hzClass(name)]; if(!d) return null;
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
function notFoundText(f){ const hs = f.hz, last = hs.length ? numOr(hs[hs.length - 1].bot) : null, s = profile.notFound || "na";
  if(s === "60") return ">60"; if(s === "bottom" && last != null) return ">" + last; return "n/a"; }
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
const limOf = (f, k) => { const l = f.lim[k]; return l && l.set ? {v: l.v || "", note: l.note || "", set: true} : {...autoLim(f, k), set: false}; };
function checks(f){
  const out = [];
  f.hz.forEach((z, i) => { const c = FD.clayByTexture[z.tex], cl = numOr(z.clay);
    if(c && cl != null && (cl < c.usdaRange[0] - 2 || cl > c.usdaRange[1] + 2)) out.push(`${z.hz || "Row " + (i+1)}: ${cl}% clay is outside the usual range for ${TEX_NAME[z.tex] || z.tex} (${c.usdaRange[0]}–${c.usdaRange[1]}%).`);
    if(i > 0){ const pb = numOr(f.hz[i-1].bot), t = numOr(z.top); if(pb != null && t != null && pb !== t) out.push(`${z.hz || "Row " + (i+1)} starts at ${t}" but the horizon above ends at ${pb}".`); }
    const t = numOr(z.top), b = numOr(z.bot); if(t != null && b != null && b <= t) out.push(`${z.hz || "Row " + (i+1)}: bottom depth must be below the top.`); });
  for(const k of ["pswt","restrictive"]){ const l = f.lim[k]; if(!l || !l.set) continue; const a = autoLim(f, k);
    if(String(l.v).trim() !== String(a.v).trim()) out.push(k === "pswt" ? `PSWT ${l.v} differs from the first horizon with depletions or a low-chroma matrix (${a.v}) — check it.` : `Restrictive layer ${l.v}: no horizon looks restrictive at that depth — add a note saying why.`); }
  return out;
}

/* ---- GPS test hole ---- */
let gps = null;
function gpsStart(){
  if(!navigator.geolocation){ note("Location isn't available in this browser"); return; }
  if(gps) return;
  gps = {reads: [], t0: Date.now(), id: null};
  $("gpsbar").hidden = false; gpsShow();
  gps.id = navigator.geolocation.watchPosition(p => { if(!gps) return;
      gps.reads.push({lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 99}); if(gps.reads.length > 12) gps.reads.shift();
      const b = gpsBest(); gpsShow();
      if(gps.reads.length >= 5 && b.acc <= 5) gpsPlace(); },
    err => { note(err.code === 1 ? "Location permission was denied — allow it in your browser settings" : "Couldn't get your location"); gpsStop(); },
    {enableHighAccuracy: true, maximumAge: 0, timeout: 30000});
  gps.timer = setInterval(() => { if(!gps) return; gpsShow(); if(Date.now() - gps.t0 > 25000 && gps.reads.length) gpsPlace(); }, 1000);
}
function gpsBest(){ const r = gps.reads; if(!r.length) return null;
  const min = Math.min(...r.map(x => x.acc)), use = r.filter(x => x.acc <= min*1.5);
  let w = 0, la = 0, lo = 0; for(const x of use){ const k = 1/(x.acc*x.acc); w += k; la += x.lat*k; lo += x.lon*k; }
  return {lat: la/w, lon: lo/w, acc: min, n: use.length}; }
function gpsShow(){ if(!gps) return; const b = gpsBest(), s = Math.round((Date.now() - gps.t0)/1000);
  $("gpsT").textContent = b ? `GPS ±${Math.round(b.acc*3.28)} ft` : "Waiting for GPS…";
  $("gpsS").textContent = b ? ` · ${gps.reads.length} reading${gps.reads.length > 1 ? "s" : ""}${b.acc > 5 ? " · hold still" : ""}` : ` · ${s}s`;
  $("gpsGo").disabled = !b; }
function gpsStop(){ if(!gps) return; if(gps.id !== null) navigator.geolocation.clearWatch(gps.id); clearInterval(gps.timer); gps = null; $("gpsbar").hidden = true; }
function gpsPlace(){ const b = gps && gpsBest(); if(!b) return; gpsStop();
  const before = snap(), p = toMerc(b.lon, b.lat), it = addPin(p, nextHoleLabel(), "hole");
  it.gps = {acc: Math.round(b.acc*3.28), n: b.n}; fieldOf(it);
  selId = it.id; selVtx = -1; if(tool !== "select") setTool("select");
  view.cx = p[0]; view.cy = p[1]; view.z = Math.max(view.z, 19); changed(); commit(before);
  note(`${it.label} placed — GPS ±${it.gps.acc} ft. Drag the pin if it's off.`, 4000); openLog(it.id); }
$("gpsHole").addEventListener("click", gpsStart);
$("gpsGo").addEventListener("click", gpsPlace);
$("gpsX").addEventListener("click", gpsStop);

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

/* ---- soil log dialog ---- */
let logId = null;
const logHole = () => items.find(i => i.id === logId);
function openLog(id){ logId = id; const it = logHole(); if(!it) return; fieldOf(it);
  if(!meta.county){ const c = countyName(it); if(c) meta.county = c; }
  $("logDlg").hidden = false; renderLog(); }
function closeLog(){ $("logDlg").hidden = true; logId = null; touched(); }
let logSave = 0;
const saveLogSoon = () => { clearTimeout(logSave); logSave = setTimeout(() => { touched(); }, 500); };
const chipRow = (key, opts, val, multi) => `<div class="chips" data-chip="${key}"${multi ? ' data-multi="1"' : ""}>` +
  opts.map(([v, l]) => { const on = multi ? String(val || "").toLowerCase().split("/").includes(v.toLowerCase()) : String(val || "").toLowerCase() === v.toLowerCase();
    return `<button type="button" data-v="${esc(v)}" aria-pressed="${on}" title="${esc(l || v)}">${esc(v)}</button>`; }).join("") + `</div>`;
const fld = (label, inner, cls) => `<label class="fl${cls ? " " + cls : ""}"><span>${label}</span>${inner}</label>`;
const inp = (key, val, ph, extra) => `<input class="inp" data-f="${key}" value="${esc(val ?? "")}" placeholder="${esc(ph || "")}" autocomplete="off" ${extra || ""}>`;
function renderLog(){
  const it = logHole(); if(!it){ closeLog(); return; }
  const f = fieldOf(it), body = $("logBody"), keepScroll = body.scrollTop, cp = countyProfile(it);
  $("logT").textContent = (it.label || "Test hole") + " — soil log";
  const gpsTxt = it.gps ? `GPS ±${it.gps.acc} ft` : "placed on the map";
  let h = `<p class="hint">${esc(gpsTxt)} · ${esc(countyName(it) || "county unknown")}. Ochre values are suggestions — tap or type to confirm.</p>`;
  // job info (shared by all holes)
  h += `<details class="job"${meta.client || meta.address ? "" : " open"}><summary>Job info <span>${esc([meta.client, meta.address].filter(Boolean).join(" · ") || "applicant, address, parcel")}</span></summary><div class="grid2">` +
    fld("Applicant", `<input class="inp" data-m="client" value="${esc(meta.client || "")}">`) + fld("Applicant phone", `<input class="inp" data-m="appPhone" inputmode="tel" value="${esc(meta.appPhone || "")}">`) +
    fld("Applicant address", `<input class="inp" data-m="appAddr" value="${esc(meta.appAddr || "")}">`) + fld("City, state ZIP", `<input class="inp" data-m="appAddr2" value="${esc(meta.appAddr2 || "")}">`) +
    fld("Property address", `<input class="inp" data-m="address" value="${esc(meta.address || "")}">`) + fld("City, state ZIP", `<input class="inp" data-m="address2" value="${esc(meta.address2 || "")}">`) +
    fld("County", `<input class="inp" data-m="county" value="${esc(meta.county || "")}">`) + fld("Township / Sec.", `<input class="inp" data-m="township" value="${esc(meta.township || "")}">`) +
    fld("Lot / parcel #", `<input class="inp" data-m="parcel" value="${esc(meta.parcel || "")}">`) + `</div></details>`;
  // site
  h += `<h4>Site</h4><div class="grid2">` + fld("Date", inp("date", f.date)) + fld("Land use / vegetation", inp("landuse", f.landuse, "e.g. hay field", 'list="luList"')) + `</div>` +
    fld("Method", chipRow("method", [["pit","Pit"],["auger","Auger"],["probe","Probe"]], f.method)) +
    fld("Landform", chipRow("landform", LANDFORMS.map(v => [v, v]), f.landform)) +
    fld("Position on landform", chipRow("position", POSITIONS.map(v => [v, v]), f.position)) +
    `<div class="grid2">` + fld("Percent slope", `<div class="ll">${inp("slope", f.slope, "e.g. 3-8", 'inputmode="decimal"')}<button type="button" class="btn alt sm" data-a="slope">From elevation</button></div>`) +
    fld("Shape of slope", chipRow("shape", SHAPES.map(v => [v, v]), f.shape)) + `</div>`;
  // horizons
  h += `<h4>Horizons</h4>`;
  if(!f.hz.length){
    const prev = holes().filter(o => o.id !== it.id && o.field && o.field.hz && o.field.hz.length).pop();
    h += `<div class="row">` + (prev ? `<button type="button" class="btn sm" data-a="copyprev">Copy ${esc(prev.label || "previous hole")}</button>` : "") +
      `<button type="button" class="btn ${prev ? "alt " : ""}sm" data-a="county">Start from ${esc(cp.name ? cp.name + " County" : "typical")} profile</button><button type="button" class="btn alt sm" data-a="addhz">Blank horizon</button></div>` +
      (cp.name ? `<p class="hint">${esc(cp.name)} County profile: ${cp.rows.map(r => `${r.horizon} ${r.top}–${r.bottom}" ${r.texture}`).join(", ")}${cp.conf === "low" ? " (few past holes — a rough guess)" : ""}.</p>` : "");
  }
  f.hz.forEach((z, i) => {
    const c = cls => isSug(z, cls) ? " sug" : "";
    const dd = FD.horizonDefaults[hzClass(z.hz)], mpicks = (dd && dd.commonMatrixColours || ["10YR 4/3","10YR 5/4","10YR 5/6"]).slice(0, 4);
    h += `<div class="hcard" data-i="${i}"><div class="hhead"><input class="inp hzname${c("hz")}" data-z="hz" value="${esc(z.hz)}" placeholder="Horizon" aria-label="Horizon name" autocomplete="off">` +
      `<input class="inp num${c("top")}" data-z="top" value="${esc(z.top)}" inputmode="decimal" aria-label="Top depth (in.)"><span>–</span><input class="inp num${c("bot")}" data-z="bot" value="${esc(z.bot)}" inputmode="decimal" aria-label="Bottom depth (in.)"><span class="u">in.</span>` +
      `<button type="button" class="x" data-a="delhz" aria-label="Delete horizon ${esc(z.hz)}">${ICON_TRASH}</button></div>` +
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
  });
  if(f.hz.length) h += `<div class="row"><button type="button" class="btn sm" data-a="addhz">+ Add horizon</button></div>`;
  // limiting conditions
  h += `<h4>Limiting conditions <span>(depth in inches)</span></h4><div class="lims">`;
  for(const [k, name] of LIMS){ const l = limOf(f, k);
    h += `<div class="lim" data-k="${k}"><b>${name}</b><input class="inp num${l.set ? "" : " sug"}" data-l="v" value="${esc(l.v)}" aria-label="${name} depth">` +
      `<input class="inp${l.set ? "" : " sug"}" data-l="note" value="${esc(l.note)}" placeholder="note" aria-label="${name} note" autocomplete="off">` +
      (l.set ? `<button type="button" class="btn alt sm" data-a="limauto" title="Go back to the suggested value">Auto</button>` : `<span class="tag">auto</span>`) + `</div>`; }
  h += `</div>` + fld("Remarks / risk factors", `<textarea class="inp" data-f="remarks" rows="2">${esc(f.remarks || "")}</textarea>`);
  const warn = checks(f); if(warn.length) h += `<div class="warn">${warn.map(w => `<p>⚠ ${esc(w)}</p>`).join("")}</div>`;
  body.innerHTML = h; body.scrollTop = keepScroll;
}
function logChanged(rerender){ saveLogSoon(); if(rerender) renderLog(); else { const f = fieldOf(logHole()), w = checks(f), box = $("logBody").querySelector(".warn");
  if(box && !w.length) box.remove(); else if(w.length){ const html = w.map(x => `<p>⚠ ${esc(x)}</p>`).join(""); if(box) box.innerHTML = html; else $("logBody").insertAdjacentHTML("beforeend", `<div class="warn">${html}</div>`); } } }
function refreshLims(){ const f = fieldOf(logHole());   // update auto values in place (keeps typing focus elsewhere)
  for(const el of $("logBody").querySelectorAll(".lim")){ const l = limOf(f, el.dataset.k); if(l.set) continue;
    el.querySelector('[data-l="v"]').value = l.v; el.querySelector('[data-l="note"]').value = l.note; } }
$("logBody").addEventListener("input", ev => {
  const el = ev.target, it = logHole(); if(!it) return; const f = fieldOf(it);
  if(el.dataset.m){ meta[el.dataset.m] = el.value; saveLogSoon(); return; }
  if(el.dataset.f){ f[el.dataset.f] = el.value; saveLogSoon(); return; }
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
$("logBody").addEventListener("change", ev => { const el = ev.target; if(el.dataset.z === "hz"){ const it = logHole(), z = fieldOf(it).hz[+el.closest(".hcard").dataset.i]; applyDefaults(z, true); logChanged(true); } });
$("logBody").addEventListener("click", async ev => {
  const it = logHole(); if(!it) return; const f = fieldOf(it);
  const chip = ev.target.closest(".chips button");
  if(chip){ const row = chip.parentElement, key = row.dataset.chip, v = chip.dataset.v, card = chip.closest(".hcard");
    const target = card ? f.hz[+card.dataset.i] : f;
    if(row.dataset.multi){ const cur = String(target[key] || "").split("/").filter(Boolean), has = cur.some(x => x.toLowerCase() === v.toLowerCase());
      target[key] = (has ? cur.filter(x => x.toLowerCase() !== v.toLowerCase()) : (card && isSug(target, key) ? [v] : [...cur, v])).join("/"); }
    else target[key] = String(target[key] || "").toLowerCase() === v.toLowerCase() && !(card && isSug(target, key)) ? "" : v;
    if(card){ unSug(target, key);
      if(key === "hz") applyDefaults(target, true);
      if(key === "tex" && (isSug(target, "clay") || !target.clay)){ target.clay = clayFor(target.tex); target.sug = target.sug || []; if(!target.sug.includes("clay")) target.sug.push("clay"); } }
    logChanged(true); return; }
  const b = ev.target.closest("[data-a]"); if(!b) return; const a = b.dataset.a;
  if(a === "addhz"){ const last = f.hz[f.hz.length - 1], cp = countyProfile(it), row = cp.rows[f.hz.length];
    let name = row ? row.horizon : last ? (/\d$/.test(last.hz) ? last.hz.replace(/\d+$/, n => +n + 1) : "C") : "A";
    const z = {hz: last || row ? name : "", top: last ? last.bot : "0", bot: "", sug: ["hz","top","bot"]};
    for(const k of HZ_FIELDS) if(z[k] == null) z[k] = "";
    if(z.hz) applyDefaults(z); const d = defaultsFor(z.hz), t = numOr(z.top);
    z.bot = row && last && numOr(row.top) === t ? String(row.bottom) : t != null ? String(Math.round(t + (d ? d.thick : 10))) : "";
    f.hz.push(z); logChanged(true);
    setTimeout(() => { const cards = $("logBody").querySelectorAll(".hcard"); const el = cards[cards.length - 1]; if(el) el.scrollIntoView({block: "nearest", behavior: "smooth"}); }, 30); }
  if(a === "delhz"){ const i = +b.closest(".hcard").dataset.i; if(f.hz[i] && (f.hz[i].matrix || f.hz[i].depl) && !confirm(`Delete horizon ${f.hz[i].hz || i + 1}?`)) return; f.hz.splice(i, 1); logChanged(true); }
  if(a === "county"){ const cp = countyProfile(it);
    f.hz = cp.rows.map(r => { const z = {hz: r.horizon, top: String(r.top), bot: String(r.bottom), matrix: "", conc: "", depl: "", tex: "", clay: "", frag: "", grade: "", size: "", type: "", cons: "", other: "", sug: ["hz","top","bot"]};
      applyDefaults(z); z.tex = r.texture; z.clay = clayFor(r.texture) || z.clay; return z; }); logChanged(true); }
  if(a === "copyprev"){ const prev = holes().filter(o => o.id !== it.id && o.field && o.field.hz && o.field.hz.length).pop(); if(!prev) return;
    f.hz = prev.field.hz.map(z => ({...z, sug: HZ_FIELDS.filter(k => z[k] !== "" && k !== "other")}));
    for(const k of ["method","landuse","landform","position","shape"]) if(!f[k] || f[k] === newField()[k]) f[k] = prev.field[k];
    logChanged(true); note(`Copied ${prev.label} — check depths, colours and redox for this hole`, 4000); }
  if(a === "limauto"){ delete f.lim[b.closest(".lim").dataset.k]; logChanged(true); }
  if(a === "slope"){ b.disabled = true; b.textContent = "Reading elevation…";
    try { const s = await slopeAt(it.pts[0]); f.slope = s < 1 ? "0-1" : String(Math.round(s)); logChanged(true); note(`Slope from lidar elevation: about ${s.toFixed(1)}% across ~80 ft at the hole`, 4000); }
    catch(e){ b.disabled = false; b.textContent = "From elevation"; note("Couldn't read the elevation here" + (navigator.onLine ? "" : " (no signal)")); } }
});
$("logClose").addEventListener("click", closeLog);
$("logPdf").addEventListener("click", () => { touched(); formPDF(); });
$("logProfile").addEventListener("click", openProfile);
$("logDlg").addEventListener("keydown", ev => { if(ev.key === "Escape") closeLog(); });

/* ---- evaluator profile dialog ---- */
const PF = [["company","Company"],["name","Evaluator name"],["addr1","Street address"],["addr2","City, state ZIP"],["phone","Phone"],["cert","Certification #"]];
function openProfile(){
  $("profBody").innerHTML = PF.map(([k, l]) => fld(l, `<input class="inp" data-p="${k}" value="${esc(profile[k] || "")}" autocomplete="off"${k === "phone" ? ' inputmode="tel"' : ""}>`)).join("") +
    fld('"Not found" written as', `<div class="seg" role="radiogroup">${[["na","n/a"],["bottom",">bottom of hole"],["60",">60"]].map(([v, l]) => `<label><input type="radio" name="pfNF" value="${v}" ${(profile.notFound || "na") === v ? "checked" : ""}>${l}</label>`).join("")}</div>`) +
    `<p class="hint">Saved on this device and printed on every soil evaluation form.</p>`;
  $("profDlg").hidden = false; }
$("profBody").addEventListener("input", ev => { const k = ev.target.dataset.p; if(k){ profile[k] = ev.target.value; saveProfile(); } });
$("profBody").addEventListener("change", ev => { if(ev.target.name === "pfNF"){ profile.notFound = ev.target.value; saveProfile(); if(logId) renderLog(); } });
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
      ops.push(`BT /${b ? "F2" : "F1"} ${sz.toFixed(2)} Tf ${xx.toFixed(2)} ${(h - y).toFixed(2)} Td ${pdfStr(s)} Tj ET`); },
    line(x1, y1, x2, y2, lw = 0.6){ ops.push(`${lw} w ${x1.toFixed(2)} ${(h - y1).toFixed(2)} m ${x2.toFixed(2)} ${(h - y2).toFixed(2)} l S`); },
    rect(x, y, rw, rh, o = {}){ const cmd = `${x.toFixed(2)} ${(h - y - rh).toFixed(2)} ${rw.toFixed(2)} ${rh.toFixed(2)} re`;
      if(o.fill) ops.push(`${o.fill} g ${cmd} f 0 g`); if(o.stroke !== false) ops.push(`${o.lw || 0.6} w ${cmd} S`); }};
  return P; }
function pdfBytes(pages){
  const objs = [], add = s => { objs.push(s); return objs.length; };
  add("<< /Type /Catalog /Pages 2 0 R >>"); add("PAGES");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids = [];
  for(const p of pages){ const content = "0 G 0 g 0.6 w\n" + p.ops.join("\n");
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`)); }
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length); for(let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255; return bytes;
}
function formPage(it){
  const P = pdfPage(792, 612), f = fieldOf(it), [lat, lon] = llOf(it.pts[0]);
  P.text(396, 34, "Site and Soil Evaluation for Sewage Treatment and Dispersal", 12.5, {b: true, align: "c"});
  const pair = (lx, vx, vw, y, label, val) => { P.text(lx, y, label, 7.5, {align: "r"}); P.text(vx, y, val, 8, {max: vw - 2}); P.line(vx - 1, y + 2.5, vx + vw, y + 2.5, 0.5); };
  const L = [["County:", meta.county || ""], ["Township / Sec.:", meta.township || ""], ["Property Address/Location:", meta.address || ""], ["", meta.address2 || ""],
    ["Applicant Name:", meta.client || ""], ["Address:", meta.appAddr || ""], ["", meta.appAddr2 || ""], ["Phone #:", meta.appPhone || ""], ["Lot #:", meta.parcel || ""],
    ["Test Hole #:", String(it.label || "").replace(/^(TH|T\.H\.)\s*/i, "")], ["Latitude/Longitude:", `${lat.toFixed(6)}  ${lon.toFixed(6)}`]];
  L.forEach(([l, v], i) => pair(150, 154, 186, 62 + i*12.4, l, v));
  const my = 62 + L.length*12.4;
  P.text(150, my, "Method:", 7.5, {align: "r"});
  [["pit","Pit"],["auger","Auger"],["probe","Probe"]].forEach(([k, l], i) => { const x = 156 + i*62; P.line(x, my + 2.5, x + 14, my + 2.5, 0.5); if(f.method === k) P.text(x + 4, my, "X", 8, {b: true}); P.text(x + 17, my, l, 7.5); });
  const M = [["Land Use / Vegetation:", f.landuse], ["Landform:", f.landform], ["Position on Landform:", f.position], ["Percent Slope:", f.slope ? String(f.slope).replace(/%$/, "") + "%" : ""], ["Shape of Slope:", f.shape]];
  M.forEach(([l, v], i) => pair(392, 396, 150, 62 + i*12.4, l, v || ""));
  const E = [["Date:", f.date], ["Evaluator:", profile.company || profile.name || ""], ["", profile.company ? profile.name || "" : ""], ["", profile.addr1 || ""], ["", profile.addr2 || ""]];
  E.forEach(([l, v], i) => pair(392, 396, 150, 62 + (i + 6)*12.4, l, v || ""));
  P.text(560, 62 + 6*12.4, "Certification Stamp or Certification #:", 7.5); P.text(690, 62 + 6*12.4, profile.cert || "", 9, {b: true});
  P.text(560, 62 + 8.3*12.4, "Signature:", 7.5); P.line(596, 62 + 8.3*12.4 + 2.5, 750, 62 + 8.3*12.4 + 2.5, 0.5);
  P.text(560, 62 + 10*12.4, "Phone#:", 7.5); P.text(592, 62 + 10*12.4, profile.phone || "", 9);
  // soil table
  const X = [44, 102, 150, 212, 264, 320, 372, 414, 458, 502, 548, 594, 640, 750], top = 228;
  P.rect(X[0], top, X[13] - X[0], 10, {fill: 0.55, stroke: false}); P.rect(X[0], top, X[13] - X[0], 10);
  const hy = top + 10, hh = 46;
  const vline = (x, y1, y2) => P.line(x, y1, x, y2);
  P.text((X[0] + X[2])/2, hy + 9, "Soil Profile", 7.5, {b: true, align: "c"});
  P.text((X[2] + X[5])/2, hy + 9, "Estimating Soil Saturation", 7.5, {b: true, align: "c"});
  P.text((X[5] + X[12])/2, hy + 9, "Estimating Soil Permeability", 7.5, {b: true, align: "c"});
  P.text((X[2] + X[5])/2, hy + 20, "Munsell Color (hue, value, chroma)", 7, {align: "c"}); P.line(X[2], hy + 13, X[5], hy + 13);
  P.text((X[3] + X[5])/2, hy + 30, "Redoximorphic Features", 7, {align: "c"}); P.line(X[2], hy + 23, X[5], hy + 23);
  P.text((X[5] + X[8])/2, hy + 20, "Texture", 7, {align: "c"}); P.text((X[8] + X[11])/2, hy + 20, "Structure", 7, {align: "c"}); P.line(X[5], hy + 23, X[11], hy + 23);
  const HD = [["Horizon"], ["Depth", "(inches)"], ["Matrix", "Color"], ["Concentrations"], ["Depletions"], ["Class"], ["Approx.", "% Clay"], ["Approx. %", "Fragments"], ["Grade"], ["Size"], ["Type", "(shape)"], ["Consistence"]];
  HD.forEach((ls, i) => ls.forEach((l, j) => P.text((X[i] + X[i+1])/2, hy + (ls.length === 2 ? 34 + j*8.5 : 40), l, 7, {align: "c", max: X[i+1] - X[i] - 2})));
  P.text((X[12] + X[13])/2, hy + 40, "Other Soil Features", 7, {b: true, align: "c"});
  const nrow = Math.max(7, f.hz.length), rh = Math.min(22, 168/nrow), ry0 = hy + hh;
  const up = s => String(s || "").toUpperCase();
  for(let r = 0; r < nrow; r++){ const y = ry0 + r*rh, z = f.hz[r]; P.line(X[0], y, X[13], y);
    if(!z) continue; const ty = y + rh/2 + 3;
    const vals = [z.hz, z.top !== "" || z.bot !== "" ? `${z.top}-${z.bot}` : "", z.matrix, z.conc, z.depl, up(z.tex), z.clay, z.frag, z.grade, String(z.size || "").replace(/\bco\b/gi, "Co").replace(/^(\w)/, c => c.toUpperCase()), up(z.type), up(z.cons)];
    vals.forEach((v, i) => P.text((X[i] + X[i+1])/2, ty, v, 9, {align: "c", max: X[i+1] - X[i] - 3}));
    P.text(X[12] + 3, ty, z.other || "", 7.5, {max: X[13] - X[12] - 6}); }
  const tb = ry0 + nrow*rh; P.line(X[0], tb, X[13], tb);
  P.rect(X[0], top, X[13] - X[0], tb - top);
  const startY = {1: hy + 23, 2: hy, 3: hy + 23, 4: hy + 33, 5: hy, 6: hy + 23, 7: hy + 23, 8: hy + 13, 9: hy + 23, 10: hy + 23, 11: hy + 13, 12: hy};
  for(let i = 1; i < 13; i++) vline(X[i], startY[i], tb);
  P.line(X[0], hy, X[13], hy); P.line(X[3], hy + 33, X[5], hy + 33); P.line(X[5], hy + 13, X[12], hy + 13);
  // limiting conditions
  const ly = tb + 4; P.rect(X[0], ly, X[13] - X[0], 9, {fill: 0.55, stroke: false});
  const lx = [44, 180, 250, 380, 750], lh = 11.5, ly2 = ly + 9;
  P.text((lx[0] + lx[1])/2, ly2 + 8.5, "Limiting Conditions", 7.5, {b: true, align: "c"}); P.text((lx[1] + lx[2])/2, ly2 + 8.5, "Depth to (in.)", 7.5, {align: "c"});
  P.text((lx[2] + lx[3])/2, ly2 + 8.5, "Descriptive Notes", 7.5, {align: "c"}); P.text(lx[3] + 4, ly2 + 8.5, "Remarks / Risk Factors:", 7.5, {b: true});
  LIMS.forEach(([k, name], i) => { const y = ly2 + lh*(i + 1), l = limOf(f, k); P.line(lx[0], y, lx[3], y); P.text(lx[0] + 2, y + 8.5, name, 7.2);
    P.text((lx[1] + lx[2])/2, y + 8.5, l.v, 9, {align: "c", max: lx[2] - lx[1] - 4}); P.text(lx[2] + 3, y + 8.5, l.note, 7.2, {max: lx[3] - lx[2] - 6}); });
  const lb = ly2 + lh*6; P.rect(lx[0], ly2, lx[4] - lx[0], lb - ly2); [1, 2, 3].forEach(i => vline(lx[i], ly2, lb));
  // remarks, wrapped
  const words = String(f.remarks || "").split(/\s+/).filter(Boolean); let line = "", ry = ly2 + 20;
  for(const w of words){ const t = line ? line + " " + w : w; if(tw(t, 7.5) > lx[4] - lx[3] - 8){ P.text(lx[3] + 4, ry, line, 7.5); ry += 9.5; line = w; if(ry > lb - 2) break; } else line = t; }
  if(line && ry <= lb - 2) P.text(lx[3] + 4, ry, line, 7.5);
  return P;
}
function refPage(){
  const P = pdfPage(612, 792);
  const table = (x, y, cols, rows, o = {}) => {   // cols = widths; rows = arrays; first row is a grey header when o.head
    const rh = o.rh || 11; let yy = y;
    rows.forEach((r, ri) => { const head = o.head && ri === 0;
      if(head) P.rect(x, yy, cols.reduce((a, b) => a + b, 0), rh, {fill: 0.8, stroke: false});
      let xx = x; r.forEach((c, ci) => { if(c != null) P.text(xx + 2, yy + rh - 3, c, o.size || 7, {b: head || (o.boldCol === ci), max: cols[ci] - 4}); xx += cols[ci]; });
      yy += rh; });
    const W = cols.reduce((a, b) => a + b, 0); P.rect(x, y, W, yy - y); let xx = x; for(const w of cols.slice(0, -1)){ xx += w; P.line(xx, y, xx, yy, 0.4); }
    for(let i = 1; i < rows.length; i++) P.line(x, y + i*rh, x + W, y + i*rh, 0.4); return yy; };
  table(48, 48, [96], [["Landforms"], ["Upland*"], ["Terrace"], ["Flood Plain"], ["Lake Plain"], ["Beach Ridge"], ["*Includes glacial till"], ["plain and end moraine"]], {head: true});
  table(150, 48, [84], [["Position on Landform"], ...POSITIONS.map(v => [v])], {head: true});
  table(252, 48, [60], [["Shape of Slope"], ...SHAPES.map(v => [v])], {head: true});
  let y = 150; P.rect(48, y, 516, 11, {fill: 0.8}); P.text(306, y + 8, "Horizon Nomenclature", 7.5, {b: true, align: "c"}); y += 11;
  table(48, y, [14, 140], [[null, "Master Horizons"], ["O", "Predominantly organic matter (litter & humus)"], ["A", "Mineral, organic matter (humus) accumulation"], ["E", "Mineral, loss of Si, Fe, Al, clay, organic matter"],
    ["B", "Subsurface accumulation of clay, Fe, Al, Si, humus"], ["C", "Little or no pedogenic alteration, soft bedrock"], ["R", "Hard bedrock"]], {head: true, rh: 13});
  table(214, y, [12, 170], [[null, "Horizon Suffixes"], ["a", "Highly decomposed organic matter"], ["b", "Buried genetic horizon"], ["d", "Densic layer (physically root restrictive)"], ["e", "Moderately decomposed organic matter"],
    ["g", "Strong gley"], ["i", "Slightly decomposed organic matter"], ["p", "Plow layer or artificial disturbance"], ["r", "Weathered or soft bedrock"], ["t", "Illuvial accumulation of silicate clay"], ["w", "Weak color or structure within B"], ["x", "Fragipan characteristics"]], {head: true});
  table(404, y, [160], [["Horizon Modifiers"], ["Numerical prefixes: used to denote"], ["lithologic discontinuities."], [""], ["Numerical suffixes: used to denote"], ["subdivisions within a master horizon."]], {head: true});
  y = 310; P.rect(48, y, 250, 11, {fill: 0.8}); P.text(173, y + 8, "Soil Texture", 7.5, {b: true, align: "c"});
  const tex = [["Coarse Sand","cos"],["Sand","s"],["Fine Sand","fs"],["Very Fine Sand","vfs"],["Loamy Coarse Sand","lcos"],["Loamy Sand","ls"],["Loamy Fine Sand","lfs"],["Loamy Very Fine Sand","lvfs"],["Coarse Sandy Loam","cosl"],["Sandy Loam","sl"],["Fine Sandy Loam","fsl"],["Very Fine Sandy Loam","vfsl"],["Loam","l"],["Silt Loam","sil"],["Silt","si"],["Sandy Clay Loam","scl"],["Clay Loam","cl"],["Silty Clay Loam","sicl"],["Sandy Clay","sc"],["Silty Clay","sic"],["Clay","c"]];
  const mods = [["Gravelly","GR"],["Fine Gravelly","FGR"],["Medium Gravelly","MGR"],["Coarse Gravelly","CGR"],["Very Gravelly","VGR"],["Extremely Gravelly","XGR"],["Cobbly","CB"],["Very Cobbly","VCB"],["Extremely Cobbly","XCB"],["Stony","ST"],["Very Stony","VST"],["Extremely Stony","XST"],["Bouldery","BY"],["Very Bouldery","VBY"],["Extremely Bouldery","XBY"],["Channery","CN"],["Very Channery","VCN"],["Extremely Channery","XCN"],["Flaggy","FL"],["Very Flaggy","VFL"],["Extremely Flaggy","XFL"]];
  const ty = table(48, y + 11, [92, 30], [["Texture Class","Abbr."], ...tex], {head: true});
  table(176, y + 11, [92, 30], [["Textural Class Modifiers",""], ...mods], {head: true});
  P.text(48, ty + 9, "*Estimate approximate clay percentage within 5 percent", 7);
  P.rect(316, y, 248, 11, {fill: 0.8}); P.text(440, y + 8, "Soil Structure", 7.5, {b: true, align: "c"});
  table(316, y + 11, [58, 14], [["Grade",""], ["Structureless","0"], ["Weak","1"], ["Moderate","2"], ["Strong","3"]], {head: true});
  table(392, y + 11, [56, 16], [["Size",""], ["Very Fine","vf"], ["Fine","f"], ["Medium","m"], ["Coarse","co"], ["Very Coarse","vc"], ["Extr. Coarse","ec"], ["Very Thin*","vn"], ["Thin*","tn"], ["Thick*","tk"], ["Very Thick*","vk"]], {head: true});
  const sy = table(468, y + 11, [72, 24], [["Type (Shape)",""], ["Granular","gr"], ["Angular Blocky","abk"], ["Subangular Blocky","sbk"], ["Platy","pl"], ["Prismatic","pr"], ["Columnar","cpr"], ["Single Grain","sg"], ["Massive","m"], ["Cloddy","CDY"]], {head: true});
  ["* Very thin, thin, thick and very thick are used for platy structure", "only: substitute thin for fine and thick for coarse."].forEach((t, i) => P.text(316, sy + 22 + i*9, t, 6.8));
  table(316, sy + 46, [120, 30], [["Moist Consistence",""], ["Loose","l"], ["Very Friable","vfr"], ["Friable","fr"], ["Firm","fi"], ["Very Firm","vfi"], ["Extremely Firm","efi"]], {head: true});
  ["For a more detailed explanation on describing and sampling soils, see the \"Field Book for Describing and Sampling Soils\"", "Schoeneberger, P.J., Wysocki, D.A., Benham, E.C., and Broderson, W.D. (editors) 2002. Field book for describing and", "sampling soils, version 2.0. Natural Resources Conservation Service, USDA, National Soil Survey Center, Lincoln, NE."]
    .forEach((t, i) => P.text(306, 690 + i*10, t, 7.2, {align: "c"}));
  return P;
}
function formPDF(onlyId){
  const list = (onlyId ? holes().filter(h => h.id === onlyId) : holes()).filter(h => h.field && h.field.hz && h.field.hz.length);
  if(!list.length){ note("No test hole has horizons yet — open a hole's soil log and add them first", 4000); return; }
  if(!profile.company && !profile.name && confirm("Your evaluator name, company and certification # go on the form. Fill in your profile now?")){ openProfile(); return; }
  const bytes = pdfBytes([...list.map(formPage), refPage()]);
  save(bytes, fileBase() + "_soil-evaluation.pdf", "application/pdf");
  note(`Soil evaluation form saved — ${list.length} test hole${list.length > 1 ? "s" : ""} + reference page`, 4000);
}
function fieldSummary(it){ const f = it.field; if(!f || !f.hz || !f.hz.length) return "No horizons logged yet";
  const p = limOf(f, "pswt"), r = limOf(f, "restrictive"), b = f.hz[f.hz.length - 1].bot;
  return `${f.hz.length} horizon${f.hz.length > 1 ? "s" : ""} to ${b}" · PSWT ${p.v} · restrictive ${r.v}`; }
