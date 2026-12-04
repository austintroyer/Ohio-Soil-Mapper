/* ============================ designer exports (user, 2026-12-03) ============================
   For the design team: a DXF (AutoCAD R12, opens in Vectorworks) in Ohio State Plane North/South, US survey feet, with layers for the
   subject parcel, the other parcels around it, test holes (point + circle + name), observations, soil areas and lines drawn on the
   Soil map, and the loaded contours (elevation as the line's Z); and a CSV of the test holes + observations for Emlid Flow / any GIS. */
function spOf(p, zone){ const [lon, lat] = toLL(p[0], p[1]); return lccFwd(lon, lat, zone); }
function dxfFile(){
  const anchor = holes()[0] ? holes()[0].pts[0] : selected.size ? [...selected.values()][0].c : [view.cx, view.cy], zone = zoneAt(anchor);
  const e = ext(), box = [Math.min(e[0], anchor[0] - 400), Math.min(e[1], anchor[1] - 400), Math.max(e[2], anchor[0] + 400), Math.max(e[3], anchor[1] + 400)];
  const inBox = bb => bb[2] >= box[0] && bb[0] <= box[2] && bb[3] >= box[1] && bb[1] <= box[3];
  const L = []; const n = v => (+v).toFixed(3), clean = s => String(s || "").replace(/[\r\n]+/g, " ").slice(0, 120);
  const poly = (layer, pts, closed, z = 0) => { if(pts.length < 2) return; L.push("0", "POLYLINE", "8", layer, "66", "1", "10", "0", "20", "0", "30", n(z), "70", closed ? "1" : "0");
    for(const p of pts){ const [x, y] = spOf(p, zone); L.push("0", "VERTEX", "8", layer, "10", n(x), "20", n(y), "30", n(z)); } L.push("0", "SEQEND", "8", layer); };
  const text = (layer, p, s, h = 2, dx = 0, dy = 0) => { const [x, y] = spOf(p, zone); L.push("0", "TEXT", "8", layer, "10", n(x + dx), "20", n(y + dy), "30", "0", "40", n(h), "1", clean(s)); };
  const point = (layer, p) => { const [x, y] = spOf(p, zone); L.push("0", "POINT", "8", layer, "10", n(x), "20", n(y), "30", "0"); L.push("0", "CIRCLE", "8", layer, "10", n(x), "20", n(y), "30", "0", "40", "1.5"); };
  let counts = {parcels: 0, holes: 0, areas: 0, contours: 0};
  for(const f of selected.values()){ for(const r of f.rings) poly("PARCEL-SUBJECT", r, true); text("PARCEL-SUBJECT", f.c, f.a.LocalParcelID || "", 3); }
  for(const f of store.parcels.values()){ if(selected.has(f.id) || !inBox(f.bb)) continue; for(const r of f.rings) poly("PARCELS", r, true); counts.parcels++; }
  for(const it of items){ if(it.priv) continue;   // private pins stay out of the designer's files
    if(it.type === "pin"){ const hole = (it.kind || "hole") === "hole", lay = hole ? "TEST-HOLES" : "OBSERVATIONS"; point(lay, it.pts[0]); text(lay, it.pts[0], it.label || (hole ? "TH" : "Observation"), 2, 2.5, 1); if(hole) counts.holes++; }
    else if(it.type === "well"){ point("WELLS", it.pts[0]); text("WELLS", it.pts[0], it.label || "Well", 2, 2.5, 1); }
    else if(closedType(it.type)){ poly("SOIL-AREAS", it.pts, true); counts.areas++; if(it.label) text("SOIL-AREAS", centroid(it.pts), it.label, 3); }
    else if(it.type === "line"){ poly("LINES", it.pts, false); }
    else if(it.type === "text" && it.label){ text("LABELS", it.pts[0], it.label, 2.5); } }
  if(typeof CT !== "undefined") for(const t of CT.values()) if(t.state === "done" && t.lines && inBox(t.ext)) for(const c of t.lines){ if(!inBox(c.bb)) continue; poly(c.major ? "CONTOURS-MAJOR" : "CONTOURS", c.pts, false, c.elev); counts.contours++; }
  const layers = ["PARCEL-SUBJECT", "PARCELS", "TEST-HOLES", "OBSERVATIONS", "WELLS", "SOIL-AREAS", "LINES", "LABELS", "CONTOURS", "CONTOURS-MAJOR"], colors = [1, 8, 6, 5, 4, 3, 7, 7, 33, 30];
  const head = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "2", "0", "ENDSEC", "0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", String(layers.length),
    ...layers.flatMap((l, i) => ["0", "LAYER", "2", l, "70", "0", "62", String(colors[i]), "6", "CONTINUOUS"]), "0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  return {text: [...head, ...L, "0", "ENDSEC", "0", "EOF"].join("\r\n") + "\r\n", zone, counts}; }
function csvFile(){ const zone = zoneAt(holes()[0] ? holes()[0].pts[0] : [view.cx, view.cy]), q = s => /[",\n]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : String(s ?? "");
  const rows = [["Name", "Code", "Longitude", "Latitude", "Ellipsoidal height", "Easting", "Northing", "Description"]];
  for(const it of items){ if((it.type !== "pin" && it.type !== "well") || it.priv) continue; const [lon, lat] = toLL(...it.pts[0]), [x, y] = lccFwd(lon, lat, zone), hole = it.type === "pin" && (it.kind || "hole") === "hole";
    const desc = hole && it.field ? (() => { const s = pastSummary(it.field); return [s.hz, s.lim].filter(Boolean).join(" · "); })() : it.obs ? [it.obs.type, it.obs.note].filter(Boolean).join(": ") : "";
    rows.push([it.label || (hole ? "TH" : "Point"), hole ? "TH" : it.type === "well" ? "WELL" : "OBS", lon.toFixed(8), lat.toFixed(8), "", x.toFixed(3), y.toFixed(3), desc]); }
  return {text: rows.map(r => r.map(q).join(",")).join("\r\n") + "\r\n", zone, n: rows.length - 1}; }
function openExport(){ const z = zoneAt(holes()[0] ? holes()[0].pts[0] : [view.cx, view.cy]);
  $("expZone").textContent = z === 3734 ? "Ohio North (EPSG 3734)" : "Ohio South (EPSG 3735)"; $("expMsg").hidden = true; $("expDlg").hidden = false; }
$("expDlg").addEventListener("click", ev => { const b = ev.target.closest("[data-exp]"); if(!b) return; const m = $("expMsg"); m.hidden = false;
  if(b.dataset.exp === "dxf"){ const f = dxfFile(); save(new Blob([f.text], {type: "application/dxf"}), `${fileBase()}_${f.zone === 3734 ? "OhioNorth" : "OhioSouth"}_USft.dxf`, "application/dxf");
    m.textContent = `DXF saved: ${f.counts.holes} test hole${f.counts.holes === 1 ? "" : "s"}, ${selected.size} subject parcel${selected.size === 1 ? "" : "s"}, ${f.counts.parcels} other parcels, ${f.counts.areas} soil areas, ${f.counts.contours} contour lines (the ones loaded on the map — zoom in on the site first for more).`; }
  if(b.dataset.exp === "csv"){ const f = csvFile(); save(new Blob([f.text], {type: "text/csv"}), `${fileBase()}_points.csv`, "text/csv"); m.textContent = `CSV saved: ${f.n} point${f.n === 1 ? "" : "s"} (longitude/latitude and State Plane feet).`; }
  if(b.dataset.exp === "x") $("expDlg").hidden = true; });
