
/* ============================ Styles library (saved line/area and pin styles) ============================ */
const LIB_KEY = KEY + "-styles";
const LIB_SEED = [
  /* a new profile starts with these line / area styles (user's own set, 2026-12-04) */
  {id: "s-soil",   group: "line", name: "Soil delineation", color: "#ff3b30", width: 2.5, dash: "solid", fill: "none", alpha: 0.2, legend: "Soil delineation"},
  {id: "s-swale",  group: "line", name: "Swale",            color: "#1c1c1e", width: 2.5, dash: "flow",  fill: "none", alpha: 0.2, legend: "Swale"},
  {id: "s-stream", group: "line", name: "Stream",           color: "#0a84ff", width: 3.8, dash: "flow",  fill: "none", alpha: 0.2, legend: "Stream"},
  {id: "s-th",   group: "pin",  name: "Test hole",        color: "#ff69b4", shape: "pin",    size: 8, kind: "hole", prefix: "TH",  legend: "Test hole locations"},
  {id: "s-pit",  group: "pin",  name: "Soil pit",         color: "#ff9500", shape: "square", size: 7, kind: "hole", prefix: "Pit", legend: "Soil pit locations"}];
/* the Observations library (user, 2026-12-03 night): its own list — name, symbol, size, colour, legend — used by Evaluate → Add observation */
const OBS_SEED = [["Spring", "#0a84ff", "circle"], ["Tile outlet", "#8e5cff", "square"], ["Ditch / swale", "#00a3a3", "triangle"], ["Wet area", "#1e90ff", "circle"],
  ["Rock outcrop", "#8b5a2b", "square"], ["Drainage way", "#00b39f", "triangle"]].map(([name, color, shape], i) => ({id: "o-" + i, group: "obs", name, color, shape, size: 8, legend: "", noLegend: true}));
let LIB = (() => { let out = null; try { const v = JSON.parse(localStorage.getItem(LIB_KEY) || "null"); if(Array.isArray(v)) out = v.filter(s => s.group === "line" || s.group === "obs"); } catch(e){}
  if(!out) out = LIB_SEED.filter(s => s.group === "line").map(s => ({...s}));
  if(!out.some(s => s.group === "obs")) out.push(...OBS_SEED.map(s => ({...s})));   // first time: the usual observations
  return out; })();
const saveLib = () => { try { localStorage.setItem(LIB_KEY, JSON.stringify(LIB)); } catch(e){} };
const activeStyle = {polyline: null, rect: null, pin: null};   // style chosen in each tool's menu (null = Default)
try { const a = JSON.parse(localStorage.getItem(KEY + "-activeStyle") || "{}"); for(const k in activeStyle) if(a[k] && LIB.find(s => s.id === a[k])) activeStyle[k] = a[k]; } catch(e){}
const saveActive = () => { try { localStorage.setItem(KEY + "-activeStyle", JSON.stringify(activeStyle)); } catch(e){} };
const libGet = id => LIB.find(s => s.id === id) || null;
const groupOf = t => t === "pin" ? "pin" : "line";
const libStyleProps = s => s.group === "pin" ? {color: s.color, shape: s.shape, size: s.size} : {color: s.color, width: s.width, dash: s.dash, fill: s.fill, alpha: s.alpha};
/* legend entry: observations are left out of the legend unless you tick it, styles are in it unless you untick it (user) */
const noLeg = s => s.group === "obs" ? s.noLegend !== false : !!s.noLegend;
const legendOf = s => (s.legend || "").trim() || s.name;
/* what a draw tool should use right now: the chosen style, or the remembered default */
function toolStyle(t){
  const s = libGet(activeStyle[t]);
  const base = styleFor(t === "polyline" ? "line" : t === "area" ? "poly" : t);
  return s ? {style: {...base, ...libStyleProps(s)}, legend: legendOf(s), styleId: s.id, noLegend: noLeg(s)} : {style: base, legend: "", styleId: null};
}
function swatchSVG(st, group){
  const c = esc(st.color || "#888");
  if(group === "pin"){
    const sh = st.shape || "circle";
    const g = sh === "square" ? `<rect x="7" y="2" width="12" height="12" fill="${c}" stroke="#fff" stroke-width="1.5"/>`
      : sh === "triangle" ? `<path d="M13 1.5L20 14H6z" fill="${c}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>`
      : sh === "cross" ? `<path d="M8 3l10 10M18 3L8 13" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`
      : sh === "pin" ? `<path d="M13 15s-5-4.6-5-8.2a5 5 0 0 1 10 0C18 10.4 13 15 13 15z" fill="${c}" stroke="#fff" stroke-width="1.2"/><circle cx="13" cy="6.8" r="1.8" fill="#fff"/>`
      : `<circle cx="13" cy="8" r="6" fill="${c}" stroke="#fff" stroke-width="1.5"/>`;
    return `<svg class="sws" viewBox="0 0 26 16" aria-hidden="true">${g}</svg>`; }
  const dash = st.dash === "dash" ? `stroke-dasharray="5 3"` : st.dash === "dot" ? `stroke-dasharray="1.5 3" stroke-linecap="round"` : "";
  const fill = st.fill === "tint" ? `fill="${c}" fill-opacity="${Math.min(.8, (st.alpha ?? .2)*1.6)}"` : st.fill === "hatch" ? `fill="url(#h${c.slice(1)})"` : `fill="none"`;
  const pat = st.fill === "hatch" ? `<defs><pattern id="h${c.slice(1)}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4" stroke="${c}" stroke-width="1.4"/></pattern></defs>` : "";
  const flow = st.dash === "flow" ? `<path d="M10 0.3L13.5 2.5L10 4.7" fill="none" stroke="${c}" stroke-width="1.3"/>` : "";
  const sw = Math.min(3.2, Math.max(1.2, (st.width || 2)*0.8));
  if(group === "polyline")   // the Polyline tool (user, 2026-12-04): a jagged line like the tool's icon, not a rectangle
    { const P = [[2, 13.5], [9, 4], [15, 11], [24, 2.5]];
      // Directional styles: an arrow on each piece, pointing the way the line was drawn (user, 2026-12-04: arrows weren't in the preview)
      const arr = st.dash === "flow" ? P.slice(1).map((b, i) => { const a = P[i], l = Math.hypot(b[0]-a[0], b[1]-a[1]), ux = (b[0]-a[0])/l, uy = (b[1]-a[1])/l, x = a[0] + (b[0]-a[0])*0.62, y = a[1] + (b[1]-a[1])*0.62, k = 2.6;
          return `M${(x - ux*k - uy*k*0.8).toFixed(2)} ${(y - uy*k + ux*k*0.8).toFixed(2)}L${x.toFixed(2)} ${y.toFixed(2)}L${(x - ux*k + uy*k*0.8).toFixed(2)} ${(y - uy*k - ux*k*0.8).toFixed(2)}`; }).join("") : "";
      return `<svg class="sws" viewBox="0 0 26 16" aria-hidden="true"><path d="M2 13.5L9 4l6 7L24 2.5" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" ${dash}/>` +
        (arr ? `<path d="${arr}" fill="none" stroke="${c}" stroke-width="${Math.max(1.2, sw*0.8)}" stroke-linecap="round" stroke-linejoin="round"/>` : "") + `</svg>`; }
  return `<svg class="sws" viewBox="0 0 26 16" aria-hidden="true">${pat}<rect x="2" y="2.5" width="22" height="11" rx="1" ${fill} stroke="${c}" stroke-width="${sw}" ${dash}/>${flow}</svg>`;
}

/* ---- the little drop-down under Polyline / Rectangle / Add pin ---- */
let menuFor = null;
function openToolMenu(btn, t){
  const m = $("toolMenu");
  if(!m.hidden && menuFor === t){ closeToolMenu(); return; }
  menuFor = t; const g = groupOf(t), list = LIB.filter(s => s.group === g);
  const def = t === "pin" ? {...styleFor("pin")} : styleFor(t === "polyline" ? "line" : "poly");
  const cur = activeStyle[t];
  const row = (id, name, st) => `<button type="button" role="menuitemradio" aria-checked="${String(cur === id)}" data-sid="${id || ""}">${swatchSVG(st, t === "polyline" ? "polyline" : g)}<span>${esc(name)}</span>${cur === id ? '<b class="chkm">✓</b>' : ""}</button>`;
  m.innerHTML = `<div class="mh">${t === "pin" ? "Add pin" : t === "rect" ? "Rectangle" : "Polyline"} — choose a style</div>` +
    (list.length ? list.map(s => row(s.id, s.name, s)).join("") : `<p class="mempty">No saved styles yet.</p>`) +
    `<hr><button type="button" role="menuitem" data-manage="1">Manage styles</button>`;
  m.hidden = false;
  const b = btn.getBoundingClientRect(), mw = m.offsetWidth;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, b.left + b.width/2 - mw/2)) + "px"; m.style.top = (b.bottom + 6) + "px";
  const first = m.querySelector('[aria-checked="true"]') || m.querySelector("button"); if(first) first.focus();
}
function closeToolMenu(){ const m = $("toolMenu"); if(m.contains(document.activeElement)) document.activeElement.blur(); m.hidden = true; menuFor = null; }
$("toolMenu").addEventListener("click", ev => {
  const b = ev.target.closest("button"); if(!b) return; const t = menuFor; closeToolMenu(); b.blur();
  if(b.dataset.manage){ openLibrary(); return; }
  activeStyle[t] = b.dataset.sid || null; if(t !== "pin") activeStyle.polyline = activeStyle.rect = activeStyle[t]; saveActive();
  if(t === "pin"){ if(draft) setTool("select"); openXY(libGet(activeStyle.pin)); }
  else if(tool === t && draft){ Object.assign(draft, toolStyle(t)); updateDrawbar(); schedule(); }   // switch style without losing points
  else setTool(t);
});
$("toolMenu").addEventListener("keydown", ev => {
  const bs = [...$("toolMenu").querySelectorAll("button")], i = bs.indexOf(document.activeElement);
  if(ev.key === "ArrowDown"){ ev.preventDefault(); bs[(i + 1) % bs.length].focus(); }
  if(ev.key === "ArrowUp"){ ev.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
  if(ev.key === "Escape"){ ev.stopPropagation(); closeToolMenu(); }
});
document.addEventListener("pointerdown", ev => { if(!$("toolMenu").hidden && !$("toolMenu").contains(ev.target) && !ev.target.closest(".tb[data-tool]")) closeToolMenu(); }, true);

/* ---- the library window ---- */
let libEditing = null, libKind = "line", libBackTo = null;
function openLibrary(kind, backTo){ libKind = kind === "obs" ? "obs" : "line"; libBackTo = backTo || null; libEditing = null; renderLibrary(); $("libDlg").hidden = false;
  const t = $("libDlg").querySelector("h3"); if(t) t.textContent = libKind === "obs" ? "Observations library" : "Styles library"; }
function renderLibrary(){
  const box = $("libBody");
  if(libEditing){ renderLibForm(box); return; }
  const sec = (g, title, addLabel) => {
    const list = LIB.filter(s => s.group === g);
    return `<h4>${title}</h4>` + (list.length ? list.map(s => `<div class="lrow">${swatchSVG(s, g === "obs" ? "pin" : g)}<div class="t"><b>${esc(s.name)}</b><span class="meta">${esc(libDesc(s))}</span></div>
      <button type="button" class="btn alt sm" data-edit="${s.id}">Edit</button><button type="button" class="x" data-del="${s.id}" aria-label="Delete ${esc(s.name)}">×</button></div>`).join("")
      : `<p class="empty">No ${g === "pin" ? "pin" : g === "obs" ? "observations" : "line"} styles yet.</p>`) +
      `<button type="button" class="btn alt sm addst" data-new="${g}">+ ${addLabel}</button>`; };
  box.innerHTML = libKind === "obs" ? `<p class="hint">What Evaluate → Add observation offers. Each one drops as a point with its own symbol, size and colour.</p>` + sec("obs", "Observations", "New observation")
    : sec("line", "Polylines, areas and rectangles", "New style");
  box.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => { libEditing = {...libGet(b.dataset.edit)}; renderLibrary(); }));
  box.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => { const s = libGet(b.dataset.del);
    if(!confirm(`Delete the style "${s.name}"? Things already drawn with it keep their look.`)) return;
    LIB = LIB.filter(x => x.id !== s.id); for(const k in activeStyle) if(activeStyle[k] === s.id) activeStyle[k] = null; saveLib(); saveActive(); renderLibrary(); }));
  box.querySelectorAll("[data-new]").forEach(b => b.addEventListener("click", () => {
    const g = b.dataset.new; libEditing = g === "obs" ? {id: "", group: "obs", name: "", color: "#0a84ff", shape: "circle", size: 8, legend: "", noLegend: true} : g === "pin" ? {id: "", group: "pin", name: "", color: "#ff69b4", shape: "circle", size: 8, kind: "hole", prefix: "TH", legend: ""}
      : {id: "", group: "line", name: "", color: "#ff3b30", width: 2.5, dash: "solid", fill: "none", alpha: 0.2, legend: ""}; renderLibrary(); }));
  $("libFoot").hidden = false;
}
const libDesc = s => s.group === "obs" ? [{circle: "Circle", square: "Square", triangle: "Triangle", pin: "Teardrop", cross: "Cross"}[s.shape] || "Circle", "size " + (s.size || 8), noLeg(s) ? "not in the legend" : "legend: " + legendOf(s)].join(" · ") : s.group === "pin"
  ? [{circle: "Circle", square: "Square", triangle: "Triangle", pin: "Teardrop", cross: "Cross"}[s.shape] || "Circle", s.prefix ? `labels ${s.prefix} 1, ${s.prefix} 2…` : "", s.kind === "other" ? "other point" : "", "legend: " + legendOf(s)].filter(Boolean).join(" · ")
  : [`${s.width} px`, {solid: "solid", dash: "dashed", dot: "dotted", flow: "directional"}[s.dash] || "solid", s.fill === "none" ? "no fill" : s.fill === "hatch" ? "hatch fill" : "tint fill", noLeg(s) ? "not in the legend" : "legend: " + legendOf(s)].join(" · ");
/* live preview in the style editor: a closed area drawn by the same code (and at the same size) as on the map */
const styleBg = new Image(); styleBg.src = "style-bg.jpg";
styleBg.onload = () => { if(!libEditing) return; if(libEditing.group === "obs") drawPinPreview($("libCv"), libEditing); else if(libEditing.group !== "pin") drawStylePreview($("libCv"), libEditing); };
/* the same field picture for an observation (user, 2026-12-03 night): its symbol, at its size and colour, with its name, as on the map */
function drawPinPreview(cvEl, s){
  if(!cvEl) return;
  const w = Math.max(200, cvEl.clientWidth || 320), h = 200, dpr = Math.min(2, devicePixelRatio || 1);
  cvEl.width = Math.round(w*dpr); cvEl.height = Math.round(h*dpr); cvEl.style.height = h + "px";
  const g = cvEl.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if(styleBg.complete && styleBg.naturalWidth){ const k = Math.max(w/styleBg.naturalWidth, h/styleBg.naturalHeight), iw = styleBg.naturalWidth*k, ih = styleBg.naturalHeight*k; g.drawImage(styleBg, (w - iw)/2, (h - ih)/2, iw, ih); }
  else { g.fillStyle = "#4f5a44"; g.fillRect(0, 0, w, h); }
  const it = {type: "pin", kind: "other", label: s.name || "Observation", pts: [[w/2, h/2]], style: {...styleFor("pin"), color: s.color, shape: s.shape || "circle", size: s.size || 8}};
  const saved = {ctx, DPR, placed: typeof placed !== "undefined" ? placed : null}; ctx = g; DPR = dpr; if(saved.placed) placed = [];
  try { drawItem(it, [0, 0, w, h], 1, false); } catch(e){} finally { ctx = saved.ctx; DPR = saved.DPR; if(saved.placed) placed = saved.placed; schedule(); }
}
function drawStylePreview(cvEl, s){
  if(!cvEl) return;
  const w = Math.max(200, cvEl.clientWidth || 320), h = 230, dpr = Math.min(2, devicePixelRatio || 1);
  cvEl.width = Math.round(w*dpr); cvEl.height = Math.round(h*dpr); cvEl.style.height = h + "px";
  const g = cvEl.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if(styleBg.complete && styleBg.naturalWidth){   // field aerial, scaled to cover the box
    const k = Math.max(w/styleBg.naturalWidth, h/styleBg.naturalHeight), iw = styleBg.naturalWidth*k, ih = styleBg.naturalHeight*k;
    g.drawImage(styleBg, (w - iw)/2, (h - ih)/2, iw, ih);
  } else { g.fillStyle = "#4f5a44"; g.fillRect(0, 0, w, h); }
  const bw = Math.min(w*0.85, h*2.1), ox = (w - bw)/2;   // keep the shape's proportions on wide dialogs
  const pts = [[.04,.30],[.45,.12],[.96,.30],[.86,.82],[.40,.90],[.02,.62]].map(([x, y]) => [ox + x*bw, h - y*h]);
  const it = {type: "poly", label: "", pts, style: {color: s.color, width: s.width || 2.5, dash: s.dash || "solid", fill: s.fill || "none", alpha: s.alpha ?? .2}};
  const saved = {ctx, DPR}; ctx = g; DPR = dpr; hatchCache.clear();
  try { drawItem(it, [0, 0, w, h], 1, false); } finally { ctx = saved.ctx; DPR = saved.DPR; hatchCache.clear(); schedule(); }
}
function renderLibForm(box){
  const s = libEditing, obs = s.group === "obs", pin = s.group === "pin" || obs;
  const radios = (name, opts, val) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? "checked" : ""}>${l}</label>`).join("")}</div>`;
  let h = (obs ? `<canvas class="lcv" id="libCv" aria-label="Preview of this observation on a field"></canvas>` : pin ? "" : `<canvas class="lcv" id="libCv" aria-label="Preview of an area drawn with this style"></canvas>`) + `<div class="lprev" id="libPrev"${pin && !obs ? "" : " hidden"}></div>
    <label class="f">Style name<input class="inp" data-k="name" value="${esc(s.name)}" placeholder="${obs ? "e.g. Sinkhole" : pin ? "e.g. Soil pit" : "e.g. Soil delineation"}" autocomplete="off"></label>
    <div class="f"><span>Legend entry <span style="font-weight:500">(optional — blank = style name)</span></span><div class="lg"><label class="chk"><input type="checkbox" id="libLegOn" ${noLeg(s) ? "" : "checked"}> In the legend</label><input class="inp" data-k="legend" value="${esc(s.legend || "")}" autocomplete="off" aria-label="Legend name"${noLeg(s) ? " disabled" : ""}></div></div>
    <div style="display:grid;gap:4px"><span class="lab">Color</span><div class="swatches" id="libSw"></div></div>`;
  const row = (label, ctrl, id) => `<div class="f lrow2"${id ? ` id="${id}"` : ""}><span class="lab">${label}</span>${ctrl}</div>`;
  if(pin) h += row("Symbol", radios("lsShape", SHAPE_OPTS, s.shape)) +
    row(LBL.symbolSize, sliderHTML('data-k="size"', 4, 16, 1, s.size || 8, LBL.symbolSize)) + (obs ? "" :
    `<label class="f"><span>Label prefix <span style="font-weight:500">(pins number themselves: Pit 1, Pit 2…)</span></span><input class="inp" data-k="prefix" value="${esc(s.prefix || "")}" autocomplete="off"></label>` +
    row("Type", radios("lsKind", [["hole","Test hole"],["other","Other point"]], s.kind || "hole")));
  else h += row(LBL.lineType, radios("lsDash", LINE_OPTS, s.dash || "solid")) +
    row(LBL.lineSize, sliderHTML('data-k="width"', 0.8, 8, 0.2, s.width || 2.5, LBL.lineSize)) +
    row(LBL.fillType, radios("lsFill", FILL_OPTS, s.fill || "none")) +
    row(LBL.fillPct, sliderHTML('data-k="alpha"', 0.05, 0.6, 0.05, s.alpha ?? .2, "Fill strength"), "libAlpha");
  h += `<p class="hint bad" id="libErr"></p><div class="row"><button type="button" class="btn alt" id="libBack">Cancel</button><button type="button" class="btn" id="libSave">Save style</button></div>`;
  box.innerHTML = h; $("libFoot").hidden = true; wireSliders(box);
  const prev = () => { $("libPrev").innerHTML = swatchSVG(s, pin ? "pin" : s.group) + `<b>${esc(s.name || "New style")}</b>`; if(obs) drawPinPreview($("libCv"), s); if(!pin){ drawStylePreview($("libCv"), s); $("libAlpha").classList.toggle("off", (s.fill || "none") === "none"); } };
  const sw = () => { $("libSw").innerHTML = PRESETS.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${c.toLowerCase() === s.color.toLowerCase()}"></button>`).join("") + `<input type="color" id="libCol" value="${s.color}" aria-label="Custom color">`;
    $("libSw").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { s.color = b.dataset.c; sw(); prev(); }));
    $("libCol").addEventListener("input", () => { s.color = $("libCol").value; prev(); }); };
  sw(); prev();
  box.querySelectorAll("[data-k]").forEach(el => el.addEventListener("input", () => { s[el.dataset.k] = el.type === "range" ? parseFloat(el.value) : el.value; prev(); }));
  const radio = (name, k) => box.querySelectorAll(`input[name=${name}]`).forEach(el => el.addEventListener("change", () => { s[k] = el.value; prev(); }));
  radio("lsShape", "shape"); radio("lsKind", "kind"); radio("lsDash", "dash"); radio("lsFill", "fill");
  $("libLegOn").addEventListener("change", () => { s.noLegend = !$("libLegOn").checked; box.querySelector("[data-k=legend]").disabled = noLeg(s); });   // legend entry optional (user)
  $("libBack").addEventListener("click", () => { libEditing = null; renderLibrary(); });
  $("libSave").addEventListener("click", () => {
    s.name = (s.name || "").trim(); if(!s.name){ $("libErr").textContent = "Give the style a name."; return; }
    if(pin && !obs) s.prefix = (s.prefix || "").trim();
    if(s.id){ const i = LIB.findIndex(x => x.id === s.id); if(i >= 0) LIB[i] = {...s}; else LIB.push({...s}); }
    else { s.id = "s-" + Date.now().toString(36); LIB.push({...s}); }
    saveLib(); libEditing = null; renderLibrary(); note(`Saved style "${s.name}"`); });
  setTimeout(() => box.querySelector("[data-k=name]").focus(), 30);
}
$("libClose").addEventListener("click", () => { $("libDlg").hidden = true; renderPanel(); const b = libBackTo; libBackTo = null; if(b) b(); });
function styleFromItem(it){
  const st = it.style;
  if(it.type === "pin"){ const m = /^(.*?)\s*\d+\s*$/.exec(it.label || ""); return {id: "", group: "pin", name: (it.legend || "").replace(/\s*locations?$/i, "") || "", color: st.color, shape: st.shape || "circle", size: st.size || 8, kind: it.kind || "hole", prefix: m ? m[1] : "", legend: it.legend || ""}; }
  return {id: "", group: "line", name: it.legend || it.label || "", color: st.color, width: st.width || 2.5, dash: st.dash || "solid", fill: st.fill || "none", alpha: st.alpha ?? .2, legend: it.legend || ""};
}
function saveItemAsStyle(it){ libEditing = styleFromItem(it); renderLibrary(); $("libDlg").hidden = false; }
function applyStyleToItem(it, s){
  Object.assign(it.style, libStyleProps(s)); it.legend = legendOf(s); it.styleId = s.id; it.noLegend = noLeg(s);
  if(it.type === "pin") it.kind = s.kind || "hole";
}
