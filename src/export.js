
/* ============================ coordinate zone ============================ */
function zoneAt(p){
  for(const c of store.counties.values()) if(p[0] >= c.bb[0] && p[0] <= c.bb[2] && p[1] >= c.bb[1] && p[1] <= c.bb[3] && pip(c.rings, p[0], p[1])){
    const sp = String(c.a.state_plane || ""); if(/north/i.test(sp)) return 3734; if(/south/i.test(sp)) return 3735; return zoneFor(c.a.name || ""); }
  if(meta.county && COUNTIES.includes(titleCase(meta.county))) return zoneFor(meta.county);
  return latOfY(p[1]) >= 40.1 ? 3734 : 3735;
}
const allPts = () => items.filter(i => !i.priv).flatMap(i => i.leader ? [...i.pts, i.leader] : i.pts).concat([...selected.values()].flatMap(f => f.rings.flat()));

/* ============================ map sheet (PDF) ============================ */
/* page layout, in inches */
const PAGES = {"L-l": [11, 8.5], "L-p": [8.5, 11], "T-l": [17, 11], "T-p": [11, 17]};
function pageLayout(key){
  const [pw, ph] = PAGES[key], m = 0.25;
  return {pw, ph, land: pw > ph, big: pw*ph > 120, map: [m, m, pw - 2*m, ph - 2*m]};
}
const NICE = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000];
/* ---- photo colour: the full-resolution imagery service comes back duller than the map tiles,
   so the photo is colour-matched to the tiles (measured per page when tiles are on hand, else a fixed curve) ---- */
const PHOTO_KNOTS = [   // [photo value, tile value] per channel, measured from the same scene
  [[0,0],[64,61],[67,66],[82,85],[126,138],[178,194],[255,255]],
  [[0,0],[59,62],[64,70],[77,85],[114,127],[168,180],[255,255]],
  [[0,0],[50,53],[53,56],[66,72],[99,115],[152,175],[255,255]]];
let photoLUT = null;   // last per-page match, reused for the PDF
function lutFromKnots(knots){ return knots.map(k => { const t = new Uint8ClampedArray(256);
  for(let v = 0; v < 256; v++){ let i = 1; while(i < k.length - 1 && k[i][0] < v) i++; const [x0, y0] = k[i-1], [x1, y1] = k[i];
    t[v] = Math.round(y0 + (y1 - y0)*(x1 === x0 ? 0 : (v - x0)/(x1 - x0))); } return t; }); }
const FIXED_LUT = lutFromKnots(PHOTO_KNOTS);
function quantiles(data, ch, skip, qs){ const h = new Uint32Array(256); let n = 0;
  for(let i = 0; i < data.length; i += 4){ if(skip && skip(data, i)) continue; h[data[i+ch]]++; n++; }
  if(n < 500) return null; const out = []; let acc = 0, v = 0;
  for(const q of qs){ const target = q*n; while(v < 255 && acc + h[v] < target){ acc += h[v]; v++; } out.push(v); } return out; }
/* compare the photo with the tiles for the same page and build a curve per channel */
function matchPhotoToTiles(photo, tilesC){
  const w = tilesC.width, h = tilesC.height, pc = document.createElement("canvas"); pc.width = w; pc.height = h;
  const pg = pc.getContext("2d", {willReadFrequently: true}); pg.drawImage(photo, 0, 0, w, h);
  const P = pg.getImageData(0, 0, w, h).data, T = tilesC.getContext("2d", {willReadFrequently: true}).getImageData(0, 0, w, h).data;
  const hole = (d, i) => d[i] === 255 && d[i+1] === 0 && d[i+2] === 255;   // tile not loaded (magenta)
  let holes = 0; for(let i = 0; i < T.length; i += 4) if(hole(T, i)) holes++;
  if(holes > 0.15*w*h) return null;
  const qs = [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99], knots = [];
  for(let ch = 0; ch < 3; ch++){
    const skip = (d, i) => hole(T, i);
    const qp = quantiles(P, ch, skip, qs), qt = quantiles(T, ch, skip, qs); if(!qp || !qt) return null;
    const k = [[0, 0]]; qp.forEach((v, j) => { if(v > k[k.length-1][0]) k.push([v, Math.max(k[k.length-1][1], qt[j])]); }); k.push([255, 255]); knots.push(k); }
  return lutFromKnots(knots);
}
function recolorPhoto(img, lut){
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d", {willReadFrequently: true}); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data, [R, G, B] = lut;
  for(let i = 0; i < d.length; i += 4){ d[i] = R[d[i]]; d[i+1] = G[d[i+1]]; d[i+2] = B[d[i+2]]; }
  g.putImageData(id, 0, 0); return c;
}
/* fetch one background image for the frame (CORS-safe, unlike the screen tiles) */
async function fetchBg(box, w, h){
  const bm = basemap(); if(bm === "none") return null;
  const src = bm === "current" ? {url: "https://maps.ohio.gov/image/rest/services/osip_most_current/ImageServer/exportImage", kind: "image"}
    : bm === "osip3" ? {url: "https://maps.ohio.gov/image/rest/services/osip_3_cache/MapServer/export", kind: "map"}
    : {url: "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/export", kind: "map"};
  const one = async (bb, pw, ph) => {
    const p = {bbox: bb.join(","), bboxSR: 102100, imageSR: 102100, size: `${pw},${ph}`, format: "jpg", f: "image"};
    if(src.kind === "map") Object.assign(p, {transparent: "false", dpi: "96"}); else Object.assign(p, {compressionQuality: "88", interpolation: "RSP_BilinearInterpolation"});
    const r = await fetch(src.url, {method: "POST", body: new URLSearchParams(p)});
    if(!r.ok) throw new Error("aerial service answered " + r.status);
    const blob = await r.blob(); if(/json|text/.test(blob.type)) throw new Error("aerial service sent an error");
    return createImageBitmap(blob); };
  const MAX = 3000;   // the service won't hand out giant images, so big (high-dpi) pages are fetched in pieces and joined
  if(Math.max(w, h) <= MAX) return one(box, Math.round(w), Math.round(h));
  const nx = Math.ceil(w/MAX), ny = Math.ceil(h/MAX), c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext("2d"), jobs = [];
  for(let j = 0; j < ny; j++) for(let i = 0; i < nx; i++){
    const x0 = Math.round(i*w/nx), x1 = Math.round((i+1)*w/nx), y0 = Math.round(j*h/ny), y1 = Math.round((j+1)*h/ny);
    const bx = box[2] - box[0], by = box[3] - box[1];
    const bb = [box[0] + bx*x0/w, box[3] - by*y1/h, box[0] + bx*x1/w, box[3] - by*y0/h];
    jobs.push(one(bb, x1 - x0, y1 - y0).then(img => g.drawImage(img, x0, y0, x1 - x0, y1 - y0))); }
  await Promise.all(jobs);
  return c;
}
async function renderMap(fr, dpi, msg){
  const pxW = Math.round(fr.L.map[2]*dpi), pxH = Math.round(fr.L.map[3]*dpi), k = dpi/96;
  const box = [fr.c[0] - fr.wM/2, fr.c[1] - fr.hM/2, fr.c[0] + fr.wM/2, fr.c[1] + fr.hM/2], notes = [];
  msg("Getting the aerial…");
  let bg = null; try { bg = await fetchBg(box, pxW, pxH); if(bg && aerialBase()) bg = recolorPhoto(bg, photoLUT || FIXED_LUT); } catch(e){ notes.push("no aerial (" + e.message + ")"); }
  let contours = [];
  if($("L_contours").checked){
    // reuse the contours the preview already built for this page; only fetch elevation if some are missing
    let ready = null; const sv = {W, H, view};
    try { W = fr.L.map[2]*96; H = fr.L.map[3]*96; view = {cx: fr.c[0], cy: fr.c[1], z: Math.log2(2*O/(256*(fr.wM/W)))}; ready = contourLinesReady(grow(ext(), 0)); }
    finally { ({W, H, view} = sv); }
    if(ready) contours = ready;
    else { msg("Building contours from lidar…");
    try { const cint = parseFloat($("cint").value), g = await fetchDEMgrid(grow(box, fr.wM*0.02), 102100, 1000, 1.0);
      contours = contourGrid(smoothGrid(g, 2), cint).map(c => ({...c, major: majorOf(c.elev, cint), bb: bbox([c.pts])})); }
    catch(e){ notes.push("contours failed (" + e.message + ")"); } } }
  msg("Drawing…");
  const c = document.createElement("canvas"); c.width = pxW; c.height = pxH;
  const saved = {ctx, W, H, DPR, view, placed}, selSave = selId;
  try {
    ctx = c.getContext("2d"); DPR = k; W = pxW/k; H = pxH/k; selId = null;
    view = {cx: fr.c[0], cy: fr.c[1], z: Math.log2(2*O/(256*(fr.wM/W)))};
    EXP = {bg, contours}; hatchCache.clear(); render();
  } finally { EXP = null; ({ctx, W, H, DPR, view, placed} = saved); selId = selSave; hatchCache.clear(); schedule(); }
  return {canvas: c, notes, contours: contours.length > 0};
}
function legendEntries(withContours, fr){
  const fb = fr ? [fr.c[0] - fr.wM/2, fr.c[1] - fr.hM/2, fr.c[0] + fr.wM/2, fr.c[1] + fr.hM/2] : null;
  const onPage = it => !fb || it.pts.some(p => p[0] >= fb[0] && p[0] <= fb[2] && p[1] >= fb[1] && p[1] <= fb[3]) || (it.pts.length > 1 && vis(bbox([it.pts]), fb));
  const out = [], seen = new Map();
  for(const it of items){ if(it.type === "dim" || it.type === "text" || it.noLegend || it.priv || !onPage(it)) continue;
    const cls = closedType(it.type) || isFilledLine(it) ? "area" : it.type, s = it.style;
    const name = (it.legend || "").trim() || LEGEND_DEF(it);
    const key = [name, cls, s.color, s.fill, s.dash, s.shape, s.circle].join("|");
    if(!seen.has(key)){ const e = {name, cls, style: s}; seen.set(key, e); out.push(e); } }
  if(selected.size) out.push({name: "Parcel", cls: "parcel"});
  if($("L_soils").checked && fb && [...store.soils.values()].some(s => vis(s.bb, fb))) out.push({name: "Soil survey (NRCS)", cls: "soil"});
  if(withContours) out.push({name: `${(+$("cint").value || 2)*(PV.majorOnly ? 5 : 1)}' contour`, cls: "contour"});
  return out;
}
function wrap(g, s, maxW){ const out = []; for(const para of String(s).split("\n")){ let line = "";
    for(const w of para.split(/\s+/)){ const t = line ? line + " " + w : w; if(g.measureText(t).width > maxW && line){ out.push(line); line = w; } else line = t; } out.push(line); } return out; }
async function makeSheet(fr, msg){
  const dpi = +($("pvDpi").value) || 300, {canvas: mapC, notes, contours} = await renderMap(fr, dpi, msg);
  msg("Laying out the sheet…");
  return {canvas: composeSheet(fr, dpi, mapC, contours), notes, L: fr.L};
}
function composeSheet(fr, dpi, mapC, contours){
  const L = fr.L, I = v => v*dpi, pt = v => v*dpi/72, s = L.big ? 1.25 : 1;
  const c = document.createElement("canvas"); c.width = Math.round(L.pw*dpi); c.height = Math.round(L.ph*dpi);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  const [mx, my, mw, mh] = L.map.map(I).map(Math.round);
  // put the map on whole pixels at its own size: any sub-pixel offset or tiny rescale blurs the whole picture
  if(Math.abs(mapC.width - mw) <= 1 && Math.abs(mapC.height - mh) <= 1) g.drawImage(mapC, mx, my); else g.drawImage(mapC, mx, my, mw, mh);
  g.lineWidth = pt(1); g.strokeStyle = "#222"; g.strokeRect(mx, my, mw, mh);
  const font = (sz, wt = 600) => g.font = `${wt} ${pt(sz*s)}px Figtree, Arial, system-ui, sans-serif`;
  const box = (x, y, w, h) => { g.fillStyle = "rgba(255,255,255,.86)"; g.fillRect(x, y, w, h); g.lineWidth = pt(.6); g.strokeStyle = "rgba(0,0,0,.25)"; g.strokeRect(x, y, w, h); };
  const inset = I(0.1), pad = pt(9*s);
  g.textAlign = "left"; g.textBaseline = "top";
  // upper left: address
  const title = (meta.address || meta.title || "").trim(), loc = locationLine(fr);   // address, then "Wayne County  -  Salt Creek Twp." in small type
  if(title || loc){ font(17, 800); const lines = title ? wrap(g, title, mw*0.5 - 2*pad) : [], lh = pt(21*s), sub = pt(14*s);
    let w = lines.length ? Math.max(...lines.map(l => g.measureText(l).width)) : 0; font(10, 600); if(loc) w = Math.max(w, g.measureText(loc).width);
    w += 2*pad; const h = lines.length*lh + (loc ? sub + (lines.length ? pt(1*s) : 0) : 0) + 2*pad - pt(3*s);
    box(mx + inset, my + inset, w, h); g.fillStyle = "#222"; font(17, 800);
    lines.forEach((l, i) => g.fillText(l, mx + inset + pad, my + inset + pad + i*lh));
    if(loc){ font(10, 600); g.fillStyle = "#444"; g.fillText(loc, mx + inset + pad, my + inset + pad + lines.length*lh + (lines.length ? pt(1*s) : 0)); } }
  // upper right: legend
  const ents = legendEntries(contours, fr);
  if(ents.length){ const rowH = pt(18*s), headH = pt(19*s), sw = pt(18*s), gap = pt(9*s);
    font(11.5, 800); const headW = g.measureText("Legend").width; font(10.5, 600);
    const textW = Math.max(headW - sw - gap, ...ents.map(e => g.measureText(e.name).width));
    const w = 2*pad + sw + gap + textW, h = 2*pad + headH + ents.length*rowH - pt(3*s), x = mx + mw - inset - w, y = my + inset;
    box(x, y, w, h); g.fillStyle = "#222"; font(11.5, 800); g.textBaseline = "middle"; g.fillText("Legend", x + pad, y + pad + headH/2 - pt(2*s)); g.textBaseline = "top";
    const saveCtx = ctx; ctx = g;
    try { ents.forEach((en, i) => { const sx = x + pad, cy = y + pad + headH + i*rowH + rowH/2 - pt(2*s), st = en.style || {};
        g.save(); g.setLineDash([]); g.lineCap = "round"; g.lineJoin = "round";
        if(en.cls === "well"){ const rr = pt(6.5*s), mx2 = sx + sw/2; g.strokeStyle = st.color; if(st.circle !== false){ g.beginPath(); g.arc(mx2, cy, rr, 0, Math.PI*2); g.setLineDash([pt(1.6), pt(1.4)]); g.lineWidth = pt(0.9); g.stroke(); g.setLineDash([]); }
          const kx = pt(2.6); g.beginPath(); g.moveTo(mx2 - kx, cy - kx); g.lineTo(mx2 + kx, cy + kx); g.moveTo(mx2 + kx, cy - kx); g.lineTo(mx2 - kx, cy + kx); g.lineWidth = pt(1.4); g.lineCap = "round"; g.stroke(); }
        else         if(en.cls === "pin"){ const sz = 8, units = {pin: 3.6, triangle: 2.5, ccross: 2.9}[st.shape] || 2.5, k = (pt(12.5*s))/(units*sz);
          const center = st.shape === "pin" ? -1.8*sz : st.shape === "triangle" ? -0.22*sz : 0;
          g.translate(sx + sw/2, cy); g.scale(k, k); g.translate(0, -center); pinShape(0, 0, {...st, size: sz}); }
        else if(en.cls === "area"){ g.beginPath(); g.rect(sx, cy - pt(5*s), sw, pt(10*s));
          if(st.fill && st.fill !== "none"){ g.fillStyle = hexA(st.color, Math.min(.85, (st.alpha ?? .2)*(st.fill === "hatch" ? 2.5 : 1.6))); g.fill(); }
          g.setLineDash((DASH[st.dash] || []).map(v => v*dpi/96*0.6)); g.lineWidth = pt(1.5); g.strokeStyle = st.color; g.stroke(); }
        else if(en.cls === "line"){ g.beginPath(); g.moveTo(sx, cy); g.lineTo(sx + sw, cy); g.setLineDash((DASH[st.dash] || []).map(v => v*dpi/96*0.6)); g.lineWidth = pt(Math.max(1.2, (st.width || 2)*0.75)); g.strokeStyle = st.color; g.stroke(); }
        if(st && st.dash === "flow" && (en.cls === "line" || en.cls === "area")){   // directional: a chevron (and arrowhead on lines)
          const yy = en.cls === "line" ? cy : cy - pt(5*s), k = pt(2.6), mx2 = sx + sw*(en.cls === "line" ? 0.38 : 0.5);
          g.setLineDash([]); g.beginPath(); g.moveTo(mx2 - k, yy - k); g.lineTo(mx2 + k*0.4, yy); g.lineTo(mx2 - k, yy + k); g.lineWidth = pt(1.1); g.strokeStyle = st.color; g.stroke();
          if(en.cls === "line"){ g.beginPath(); g.moveTo(sx + sw - k*1.4, cy - k); g.lineTo(sx + sw, cy); g.lineTo(sx + sw - k*1.4, cy + k); g.stroke(); } }
        else if(en.cls === "parcel"){ g.beginPath(); g.moveTo(sx, cy); g.lineTo(sx + sw, cy); g.lineWidth = pt(2); g.strokeStyle = "#4b5563"; g.stroke(); }   // not pink (user)
        else if(en.cls === "soil"){ g.beginPath(); g.moveTo(sx, cy + pt(3)); g.lineTo(sx + sw*0.45, cy - pt(3)); g.lineTo(sx + sw, cy + pt(1)); g.lineWidth = pt(2.4); g.strokeStyle = "rgba(0,0,0,.5)"; g.stroke(); g.lineWidth = pt(1.1); g.strokeStyle = "#ffd21f"; g.stroke(); }
        else if(en.cls === "contour"){ g.beginPath(); g.moveTo(sx, cy + pt(2)); g.bezierCurveTo(sx + sw*0.3, cy - pt(4), sx + sw*0.7, cy + pt(6), sx + sw, cy - pt(1)); g.lineWidth = pt(1); g.strokeStyle = "#c98a3c"; g.stroke(); }
        g.restore();
        g.fillStyle = "#222"; font(10.5, 600); g.textBaseline = "middle"; g.fillText(en.name, sx + sw + gap, cy); g.textBaseline = "top"; });
    } finally { ctx = saveCtx; } }
  // lower right: north arrow above a scale bar
  // scale bar: always 2 inches long, alternating black/white halves, 0 / middle / end labels above it
  const total = 2*fr.scale, half = total/2, num = v => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : +v.toFixed(1)).toLocaleString();
  const barW = 2*dpi, rowH = pt(5*s), labH = pt(10*s), p2 = pt(5*s), scaleLine = `Scale: 1" = ${scaleText(fr.scale)}'`;   // tight box
  font(12.5, 800); const sW = g.measureText(scaleLine).width; font(8, 600);
  const lw0 = g.measureText("0").width, lwEnd = g.measureText(num(total)).width;
  const topH = pt(15*s), bh = p2 + topH + labH + 2*rowH + p2, bw = Math.max(barW + lw0/2 + lwEnd/2, sW) + 2*p2;
  const bx = mx + mw - inset - bw, by = my + mh - inset - bh, bar0 = bx + bw - p2 - lwEnd/2 - barW, barY = by + p2 + topH + labH;
  box(bx, by, bw, bh);
  font(12.5, 800); g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(scaleLine, bx + bw/2, by + p2 + topH/2 - pt(1.5*s));
  font(8, 600); g.textBaseline = "alphabetic";
  [[0, bar0], [half, bar0 + barW/2], [total, bar0 + barW]].forEach(([v, x]) => g.fillText(num(v), x, barY - pt(2.5*s)));
  const hw = barW/2;
  g.fillStyle = "#fff"; g.fillRect(bar0, barY, barW, 2*rowH);
  g.fillStyle = "#000"; g.fillRect(bar0, barY + rowH, hw, rowH); g.fillRect(bar0 + hw, barY, hw, rowH);
  g.lineWidth = pt(0.9); g.strokeStyle = "#000"; g.strokeRect(bar0, barY, barW, 2*rowH);
  g.beginPath(); g.moveTo(bar0 + hw, barY); g.lineTo(bar0 + hw, barY + 2*rowH); g.stroke();
  const nx = bx + bw - pad - pt(10*s), nTop = by - pt(52*s), ah = pt(20*s), aw = pt(6.5*s);
  g.save(); g.lineJoin = "round";
  for(const [lw, col] of [[pt(3.2), "rgba(255,255,255,.9)"], [pt(1), "#111"]]){
    g.beginPath(); g.moveTo(nx, nTop); g.lineTo(nx + aw, nTop + ah); g.lineTo(nx, nTop + ah*0.72); g.lineTo(nx - aw, nTop + ah); g.closePath(); g.lineWidth = lw; g.strokeStyle = col; g.stroke(); }
  g.beginPath(); g.moveTo(nx, nTop); g.lineTo(nx + aw, nTop + ah); g.lineTo(nx, nTop + ah*0.72); g.closePath(); g.fillStyle = "#111"; g.fill();
  g.beginPath(); g.moveTo(nx, nTop); g.lineTo(nx - aw, nTop + ah); g.lineTo(nx, nTop + ah*0.72); g.closePath(); g.fillStyle = "#fff"; g.fill(); g.lineWidth = pt(1); g.strokeStyle = "#111"; g.stroke();
  g.font = `700 ${pt(17*s)}px Georgia, "Times New Roman", serif`; g.textBaseline = "top";
  g.lineWidth = pt(3); g.strokeStyle = "rgba(255,255,255,.9)"; g.strokeText("N", nx, nTop + ah + pt(4*s)); g.fillStyle = "#111"; g.fillText("N", nx, nTop + ah + pt(4*s));
  g.restore();
  // lower left: small credit line
  g.textAlign = "left"; g.textBaseline = "bottom"; font(6.5, 600);
  const credit = `Imagery © OGRIP OSIP${contours ? " · Contours: USGS 3DEP" : ""} · Not a survey`;
  g.lineWidth = pt(2.2); g.strokeStyle = "rgba(0,0,0,.6)"; g.strokeText(credit, mx + inset, my + mh - inset); g.fillStyle = "#fff"; g.fillText(credit, mx + inset, my + mh - inset);
  return c;
}
function jpegPDF(jpg, pxW, pxH, ptW, ptH){
  const enc = s => new TextEncoder().encode(s), parts = [], offs = []; let len = 0;
  const add = b => { parts.push(b); len += b.length; };
  add(enc("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"));
  const obj = (n, body, stream) => { offs[n] = len; add(enc(`${n} 0 obj\n${body}\n`)); if(stream){ add(enc("stream\n")); add(stream); add(enc("\nendstream\n")); } add(enc("endobj\n")); };
  const content = enc(`q ${ptW} 0 0 ${ptH} 0 0 cm /Im0 Do Q`);
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  obj(5, `<< /Length ${content.length} >>`, content);
  const xref = len; let x = "xref\n0 6\n0000000000 65535 f \n"; for(let i = 1; i <= 5; i++) x += String(offs[i]).padStart(10, "0") + " 00000 n \n";
  add(enc(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(len); let p = 0; for(const b of parts){ out.set(b, p); p += b.length; } return out;
}

