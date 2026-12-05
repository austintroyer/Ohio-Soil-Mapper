
/* ============================ Create map: live sheet preview → PDF ============================ */
const scaleText = s => { const r = Math.round(s); return Math.abs(s - r) < 0.05 ? String(r) : s.toFixed(1); };
const PV = {open: false, dirty: false, page: "L-l", c: null, scale: 70, frame: null, raf: 0, majorOnly: false};   // majorOnly: just the major contours on the map sheet (user, 2026-12-04)
try { const s = JSON.parse(localStorage.getItem(KEY + "-sheet") || "{}"); if(PAGES[s.page]) PV.page = s.page; } catch(e){}
const STEP = 10, snap10 = s => Math.max(STEP, Math.round(s/STEP)*STEP);
$("pvScale").innerHTML = Array.from({length: 100}, (_, i) => (i + 1)*STEP).map(n => `<option value="${n}">1 inch = ${n} feet</option>`).join("");
function pvTouch(){ if(PV.open) PV.dirty = true; }
/* county + township for the address box, looked up at the middle of the page */
const fmtTwp = s => { s = titleCase(String(s || "").trim()).replace(/\s+(township|twp\.?)$/i, ""); return s ? s + " Twp." : ""; };
let twpLook = {key: "", name: null};
function autoLocation(fr){
  const [x, y] = fr.c; let county = "";
  for(const c of store.counties.values()) if(x >= c.bb[0] && x <= c.bb[2] && y >= c.bb[1] && y <= c.bb[3] && pip(c.rings, x, y)){ county = titleCase(c.a.name || "") + " County"; break; }
  let twp = null;
  for(const t of store.townships.values()) if(x >= t.bb[0] && x <= t.bb[2] && y >= t.bb[1] && y <= t.bb[3] && pip(t.rings, x, y)){ twp = fmtTwp(t.a.twp_name); break; }
  if(twp === null){
    const key = Math.round(x/100) + "," + Math.round(y/100);
    if(twpLook.key !== key){ twpLook = {key, name: null};
      post(TWP, {geometry: JSON.stringify({x, y, spatialReference: {wkid: 102100}}), geometryType: "esriGeometryPoint", inSR: 102100,
        spatialRel: "esriSpatialRelIntersects", where: "1=1", outFields: "twp_name", returnGeometry: "false"})
        .then(j => { if(twpLook.key !== key) return; const a = j.features && j.features[0] && j.features[0].attributes; twpLook.name = a ? fmtTwp(a.twp_name) : ""; PV.dirty = true; })
        .catch(() => { if(twpLook.key === key) twpLook.name = ""; }); }
    twp = twpLook.name || ""; }
  return [county, twp].filter(Boolean).join("  -  ");
}
function locationLine(fr){ const m = (meta.loc || "").trim(); return m === "-" ? "" : m || autoLocation(fr); }
function pvFrame(){ const L = pageLayout(PV.page), k = kft(PV.c[1]); return {L, c: PV.c, scale: PV.scale, wM: L.map[2]*PV.scale/k, hM: L.map[3]*PV.scale/k}; }
function pvFit(){   // centred on the job's pins and drawings; only the parcel when nothing is drawn yet (user, 2026-12-04)
  const own = items.filter(i => !i.priv).flatMap(i => i.leader ? [...i.pts, i.leader] : i.pts);
  const L = pageLayout(PV.page), pts = own.length ? own : allPts();
  if(!pts.length){ PV.c = [view.cx, view.cy]; const k = kft(view.cy), r = resAt(view.z); PV.scale = Math.max(70, Math.ceil(W*0.6*r*k/L.map[2]/STEP)*STEP); return; }
  const b = bbox([pts]), cx = (b[0]+b[2])/2, cy = (b[1]+b[3])/2, k = kft(cy);
  const gw = Math.max(40, (b[2]-b[0])*k*1.18), gh = Math.max(40, (b[3]-b[1])*k*1.18);
  PV.c = [cx, cy]; PV.scale = Math.max(70, Math.ceil(Math.max(gw/L.map[2], gh/L.map[3])/STEP)*STEP);   // never opens closer than 1 inch = 70 ft
}
/* lay the page out to fit the preview area; returns geometry in canvas css px */
function pvGeom(){
  const box = $("pvMain").getBoundingClientRect(), L = pageLayout(PV.page), pad = innerWidth >= 820 ? 14 : 8, top = pad, bot = pad;   // the buttons moved to the panel: the page gets the room (user)
  const P = Math.min((box.width - 2*pad)/L.pw, (box.height - top - bot)/L.ph);   // css px per inch
  const pw = L.pw*P, ph = L.ph*P, ox = (box.width - pw)/2, oy = top + (box.height - top - bot - ph)/2;
  return {box, L, P, ox, oy, pw, ph, map: [ox + L.map[0]*P, oy + L.map[1]*P, L.map[2]*P, L.map[3]*P]};
}
/* draw the live map (cached tiles, live contours) into a canvas sized for the preview */
/* the preview first shows the quick screen tiles, then swaps in the same full-resolution aerial the PDF uses,
   fetched at exactly the preview's pixel size so it's sharp */
let pvBgT = 0, pvBgWant = "";
function pvBgKey(fr, pxW, pxH){ return [basemap(), fr.c[0].toFixed(2), fr.c[1].toFixed(2), fr.scale, fr.L.map[2], fr.L.map[3], pxW, pxH].join("|"); }
function pvWantBg(fr, pxW, pxH){
  const key = pvBgKey(fr, pxW, pxH);
  if((PV.bg && PV.bg.key === key) || pvBgWant === key) return;
  pvBgWant = key; clearTimeout(pvBgT);
  pvBgT = setTimeout(async () => {
    const box = [fr.c[0] - fr.wM/2, fr.c[1] - fr.hM/2, fr.c[0] + fr.wM/2, fr.c[1] + fr.hM/2];
    try { let img = await fetchBg(box, pxW, pxH);
      if(img && aerialBase()){ let lut = null;
        try { const ts = await tileSample(fr, 360); if(ts) lut = matchPhotoToTiles(img, ts); } catch(e){ /* tiles not readable: use the fixed curve */ }
        if(lut) photoLUT = lut; img = recolorPhoto(img, lut || photoLUT || FIXED_LUT); }
      if(pvBgWant === key && img){ PV.bg = {key, img}; PV.dirty = true; } }
    catch(e){ /* keep the tiles */ }
    finally { if(pvBgWant === key) pvBgWant = ""; } }, 350);
}
/* the page drawn from a few map tiles, fetched readably (CORS) so their colours can be measured;
   magenta where a tile is missing. The tiles on screen can't be read back, so these are separate requests. */
async function tileSample(fr, w){
  const src = BASEMAPS[basemap()], h = Math.max(10, Math.round(w*fr.hM/fr.wM));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", {willReadFrequently: true}); g.fillStyle = "#ff00ff"; g.fillRect(0, 0, w, h);
  const e = [fr.c[0] - fr.wM/2, fr.c[1] - fr.hM/2, fr.c[0] + fr.wM/2, fr.c[1] + fr.hM/2];
  const tz = Math.min(src.max, Math.floor(Math.log2(2*O/fr.wM)) + 1), n = 2**tz, ts = 2*O/n;   // about 2 tiles across the page
  const x0 = Math.floor((e[0]+O)/ts), x1 = Math.floor((e[2]+O)/ts), y0 = Math.floor((O-e[3])/ts), y1 = Math.floor((O-e[1])/ts);
  if((x1-x0+1)*(y1-y0+1) > 12) return null;
  const jobs = [];
  for(let ty = y0; ty <= y1; ty++) for(let tx = x0; tx <= x1; tx++) jobs.push((async () => {
    const r = await fetch(src.url(tz, ty, tx), {mode: "cors"}); if(!r.ok) throw new Error("tile " + r.status);
    const bmp = await createImageBitmap(await r.blob()), k = w/fr.wM;
    g.drawImage(bmp, (-O + tx*ts - e[0])*k, (e[3] - (O - ty*ts))*k, ts*k + 0.5, ts*k + 0.5); })());
  await Promise.all(jobs);
  return c;
}
function pvRenderMap(fr, pxPerIn){
  const pxW = Math.max(10, Math.round(fr.L.map[2]*pxPerIn)), pxH = Math.max(10, Math.round(fr.L.map[3]*pxPerIn));
  const key = pvBgKey(fr, pxW, pxH), bg = PV.bg && PV.bg.key === key ? PV.bg.img : null;
  if(!bg && basemap() !== "none") pvWantBg(fr, pxW, pxH);
  const c = document.createElement("canvas"); c.width = pxW; c.height = pxH;
  const saved = {ctx, W, H, DPR, view, placed}, selSave = selId;
  try { ctx = c.getContext("2d"); W = fr.L.map[2]*96; H = fr.L.map[3]*96; DPR = pxW/W; selId = null;
    view = {cx: fr.c[0], cy: fr.c[1], z: Math.log2(2*O/(256*(fr.wM/W)))};
    EXP = {live: true, bg}; hatchCache.clear(); render(); }
  finally { EXP = null; ({ctx, W, H, DPR, view, placed} = saved); selId = selSave; hatchCache.clear(); }
  return c;
}
let pvLoadT = 0;
function pvLoad(){   // fetch parcels/roads/contours for the preview's area
  clearTimeout(pvLoadT); pvLoadT = setTimeout(() => { if(!PV.open) return; const fr = pvFrame(), saved = {W, H, view};
    try { W = fr.L.map[2]*96; H = fr.L.map[3]*96; view = {cx: fr.c[0], cy: fr.c[1], z: Math.log2(2*O/(256*(fr.wM/W)))}; loadVisible(); loadContoursView(); }
    finally { ({W, H, view} = saved); } }, 180);
}
function pvDraw(){
  const cv2 = $("pvc"), g0 = pvGeom(), sd = Math.min(3, devicePixelRatio || 1);
  cv2.width = Math.round(g0.box.width*sd); cv2.height = Math.round(g0.box.height*sd);
  // CSS size = exactly the pixel buffer ÷ screen density, so the browser doesn't stretch the canvas by a fraction of a pixel (that blurs everything)
  cv2.style.width = cv2.width/sd + "px"; cv2.style.height = cv2.height/sd + "px";
  const g = cv2.getContext("2d"); g.setTransform(sd, 0, 0, sd, 0, 0);
  g.fillStyle = "#4a5058"; g.fillRect(0, 0, g0.box.width, g0.box.height);
  const fr = pvFrame(); PV.frame = g0;
  const dpi = g0.P*sd, mapC = pvRenderMap(fr, dpi);
  const contoursOn = $("L_contours").checked;
  const page = composeSheet(fr, dpi, mapC, contoursOn);
  g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 18; g.shadowOffsetY = 4; g.fillStyle = "#fff"; g.fillRect(g0.ox, g0.oy, g0.pw, g0.ph); g.restore();
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;   // 1:1 onto screen pixels, no resampling
  g.drawImage(page, Math.round(g0.ox*sd), Math.round(g0.oy*sd)); g.restore();
  $("pvScaleNow").textContent = `1 inch = ${scaleText(PV.scale)} feet`;
  const pl = $("pvLoc"); if(pl){ const a = autoLocation(fr); if(pl.placeholder !== a) pl.placeholder = a; }
  syncScaleSelect();
}
function pvLoop(){ if(!PV.open){ PV.raf = 0; return; } if(PV.dirty){ PV.dirty = false; try { pvDraw(); } catch(e){ console.error(e); } } PV.raf = requestAnimationFrame(pvLoop); }
function syncScaleSelect(){
  const sel = $("pvScale"), r = Math.round(PV.scale), nice = r % STEP === 0 && r <= 1000 && Math.abs(PV.scale - r) < 0.05;
  let cust = sel.querySelector("option[data-custom]");
  if(nice){ if(cust) cust.remove(); sel.value = String(r); }
  else { if(!cust){ cust = document.createElement("option"); cust.dataset.custom = "1"; sel.prepend(cust); } cust.value = "c"; cust.textContent = `1 in = ${scaleText(PV.scale)} ft (custom)`; sel.value = "c"; }
}
function setScale(s, anchor){
  s = Math.min(1000, snap10(s)); if(s === PV.scale) return;
  if(anchor && PV.frame){ const f = pvFrame(), g = PV.frame, mx = (anchor[0] - (g.map[0] + g.map[2]/2))/g.map[2]*f.wM, my = (anchor[1] - (g.map[1] + g.map[3]/2))/g.map[3]*f.hM;
    const k = s/PV.scale; PV.c = [PV.c[0] + mx*(1 - k), PV.c[1] - my*(1 - k)]; }
  PV.scale = s; PV.dirty = true; pvLoad(); }
function openPreview(){
  if(draft) setTool("select");
  if(!PV.c || PV.fitJob !== meta.jobId) pvFit();   // first time for each job
  PV.fitJob = meta.jobId;
  $("pvPage").value = PV.page;
  pvContOpts();
  $("pvFields").innerHTML = `<label class="f full">Address box (upper left)<input class="inp" data-m="address" value="${esc(meta.address || "")}" placeholder="e.g. Walnut Creek Bottom Rd. NW" autocomplete="off"></label>` +
    `<label class="f full"><span>County / township line <span style="font-weight:500">(blank = automatic, - = none)</span></span><input class="inp" id="pvLoc" data-m="loc" value="${esc(meta.loc || "")}" autocomplete="off"></label>`;
  for(const el of $("pvFields").querySelectorAll("[data-m]"))
    el.addEventListener("input", () => { meta[el.dataset.m] = el.value; PV.dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(saveLocal, 500); });
  $("pvMsg").textContent = ""; $("pv").hidden = false; PV.open = true; PV.dirty = true; pvLoad(); if(typeof pvRepLabels === "function") pvRepLabels();
  if(!PV.raf) PV.raf = requestAnimationFrame(pvLoop);
}
function closePreview(){ PV.open = false; $("pv").hidden = true; changed(); }
$("tbMap").addEventListener("click", openPreview);
$("pvClose").addEventListener("click", closePreview);
$("pvPage").addEventListener("change", () => { PV.page = $("pvPage").value; try { localStorage.setItem(KEY + "-sheet", JSON.stringify({page: PV.page})); } catch(e){} PV.dirty = true; pvLoad(); });
$("pvScale").addEventListener("change", () => { const v = $("pvScale").value; if(v !== "c") setScale(+v); });
$("pvIn").addEventListener("click", () => setScale(PV.scale - STEP));
$("pvOut").addEventListener("click", () => setScale(PV.scale + STEP));
$("pvFitBtn").addEventListener("click", () => { pvFit(); PV.dirty = true; pvLoad(); });
/* contours on the map sheet: all of them, or just the major ones (every 5th — 10 ft at a 2 ft interval); remembered (user, 2026-12-04) */
function pvContOpts(){ const ci = +$("cint").value || 2, on = $("L_contours").checked; $("pvContW").hidden = !on;
  $("pvCont").options[0].textContent = `All — every ${ci} ft`; $("pvCont").options[1].textContent = `Major only — every ${ci*5} ft`; $("pvCont").value = PV.majorOnly ? "major" : "all"; }
try { PV.majorOnly = localStorage.getItem(KEY + "-majoronly") === "1"; } catch(e){}
for(const id of ["cint", "L_contours"]) $(id).addEventListener("change", () => { if(PV.open) pvContOpts(); });
$("pvCont").addEventListener("change", () => { PV.majorOnly = $("pvCont").value === "major"; try { localStorage.setItem(KEY + "-majoronly", PV.majorOnly ? "1" : "0"); } catch(e){} PV.dirty = true; });
/* export resolution: 300 dpi unless you pick another; remembered */
try { const d = localStorage.getItem(KEY + "-dpi"); if(d && $("pvDpi").querySelector(`option[value="${d}"]`)) $("pvDpi").value = d; } catch(e){}
$("pvDpi").addEventListener("change", () => { try { localStorage.setItem(KEY + "-dpi", $("pvDpi").value); } catch(e){} });
new ResizeObserver(() => { PV.dirty = true; }).observe($("pvMain"));
/* drag to pan, wheel / pinch to zoom */
{ const el = $("pvc"), P2 = new Map(); let pin = null;
  const rp = ev => { const b = el.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  el.addEventListener("pointerdown", ev => { el.setPointerCapture(ev.pointerId); P2.set(ev.pointerId, rp(ev)); pin = null; el.classList.add("drag"); });
  el.addEventListener("pointermove", ev => { if(!P2.has(ev.pointerId)) return; const p = rp(ev), prev = P2.get(ev.pointerId); P2.set(ev.pointerId, p);
    if(P2.size === 1 && PV.frame){ const f = pvFrame(), g = PV.frame; PV.c = [PV.c[0] - (p[0]-prev[0])/g.map[2]*f.wM, PV.c[1] + (p[1]-prev[1])/g.map[3]*f.hM]; PV.dirty = true; pvLoad(); }
    else if(P2.size === 2){ const [a, b] = [...P2.values()], d = Math.hypot(a[0]-b[0], a[1]-b[1]), m = [(a[0]+b[0])/2, (a[1]+b[1])/2];
      if(pin){ setScale(pin.s0*pin.d0/d, m); const f = pvFrame(), g = PV.frame; PV.c = [PV.c[0] - (m[0]-pin.m[0])/g.map[2]*f.wM, PV.c[1] + (m[1]-pin.m[1])/g.map[3]*f.hM]; PV.dirty = true; }
      pin = {d0: pin ? pin.d0 : d, s0: pin ? pin.s0 : PV.scale, m}; } });
  const end = ev => { P2.delete(ev.pointerId); pin = null; if(!P2.size) el.classList.remove("drag"); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  let acc = 0, lastWheel = 0;
  el.addEventListener("wheel", ev => { ev.preventDefault(); const now = performance.now(); if(now - lastWheel > 300) acc = 0; lastWheel = now;
    acc += ev.deltaMode === 1 ? ev.deltaY*40 : ev.deltaY;
    if(Math.abs(acc) >= 50){ setScale(PV.scale + Math.sign(acc)*STEP, rp(ev)); acc = 0; } }, {passive: false});
}
/* ask where to save first (Chrome/Edge show a Save As window); other browsers fall back to a normal download */
async function pickSaveTarget(name, kind){
  if(!window.showSaveFilePicker) return null;
  const types = kind === "png" ? [{description: "PNG image", accept: {"image/png": [".png"]}}] : [{description: "PDF document", accept: {"application/pdf": [".pdf"]}}];
  try { return await showSaveFilePicker({suggestedName: name, types}); }
  catch(e){ if(e.name === "AbortError") throw e; return null; }   // cancelled → stop; anything else → plain download
}
async function writeOut(handle, data, name, type){
  if(handle){ const w = await handle.createWritable(); await w.write(data instanceof Blob ? data : new Blob([data], {type})); await w.close(); return handle.name; }
  save(data, name, type); return name;
}
async function pvSave(kind){
  if(exporting) return;
  const base = fileBase() + "_soil_map", name = base + "." + kind;
  let handle = null;
  try { handle = await pickSaveTarget(name, kind); } catch(e){ return; }   // you cancelled the Save As window
  exporting = true; const btns = [$("pvPdf"), $("pvPng")].filter(Boolean); btns.forEach(b => b.disabled = true);
  const msg = m => $("pvMsg").textContent = m;
  try {
    const {canvas, notes, L} = await makeSheet(pvFrame(), msg); let saved;
    if(kind === "png"){ const blob = await new Promise(r => canvas.toBlob(r, "image/png")); saved = await writeOut(handle, blob, name, "image/png"); }
    else { const blob = await new Promise(r => canvas.toBlob(r, "image/jpeg", 0.9)); const jpg = new Uint8Array(await blob.arrayBuffer());
      saved = await writeOut(handle, jpegPDF(jpg, canvas.width, canvas.height, L.pw*72, L.ph*72), name, "application/pdf"); }
    try { if(!meta.jobId) meta.jobId = Date.now().toString(36); await keepMapForReport(canvas, L, false); if(typeof pvRepLabels === "function") pvRepLabels(); } catch(e){}   // the finished map also goes into the job's report (replaces the last one)
    $("pvMsg").innerHTML = `<span class="ok">Saved ${esc(saved)}.</span>` + (notes.length ? ` <span class="bad">Note: ${esc(notes.join("; "))}.</span>` : "");
  } catch(e){ console.error(e); $("pvMsg").innerHTML = `<span class="bad">${esc(e.message || "Couldn't make the map")}</span>`; }
  finally { exporting = false; btns.forEach(b => b.disabled = false); }
}
let exporting = false;
// Save PDF / Save PNG buttons were removed (user: the preview only has "Add map to report"); pvSave stays for later use
$("pvPdf")?.addEventListener("click", () => pvSave("pdf"));
$("pvPng")?.addEventListener("click", () => pvSave("png"));
