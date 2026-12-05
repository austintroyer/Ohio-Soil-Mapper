/* ============================ map engine ============================ */
const $ = id => document.getElementById(id);
const O = 20037508.342789244, RE = 6378137;
const toMerc = (lon, lat) => [RE*lon*Math.PI/180, RE*Math.log(Math.tan(Math.PI/4 + lat*Math.PI/360))];
const toLL = (x, y) => [x/RE*180/Math.PI, (2*Math.atan(Math.exp(y/RE)) - Math.PI/2)*180/Math.PI];
function lccFwd(lon, lat, wkid){   // NAD83 Ohio N/S state plane, returns US survey feet
  const P = wkid === 3734 ? [40.43333333333333, 41.7, 39.66666666666666] : [38.73333333333333, 40.03333333333333, 38.0];
  const a = 6378137, f = 1/298.257222101, e = Math.sqrt(2*f - f*f), r = Math.PI/180;
  const m = p => Math.cos(p)/Math.sqrt(1 - (e*Math.sin(p))**2);
  const t = p => Math.tan(Math.PI/4 - p/2)/((1 - e*Math.sin(p))/(1 + e*Math.sin(p)))**(e/2);
  const p1 = P[0]*r, p2 = P[1]*r, p0 = P[2]*r;
  const n = (Math.log(m(p1)) - Math.log(m(p2)))/(Math.log(t(p1)) - Math.log(t(p2))), F = m(p1)/(n*t(p1)**n);
  const R0 = a*F*t(p0)**n, R = a*F*t(lat*r)**n, th = n*(lon + 82.5)*r;
  return [(1968500*US_FT + R*Math.sin(th))/US_FT, (R0 - R*Math.cos(th))/US_FT];
}
const OHIO = [...toMerc(-84.83, 38.40), ...toMerc(-80.52, 41.98)];
const BASEMAPS = {
  current: {key:"c", max:21, url:(z,y,x) => `https://maps.ohio.gov/image/rest/services/osip_most_current_cache/MapServer/tile/${z}/${y}/${x}`},
  osip3:   {key:"3", max:21, url:(z,y,x) => `https://maps.ohio.gov/image/rest/services/osip_3_cache/MapServer/tile/${z}/${y}/${x}`},
  street:  {key:"s", max:16, url:(z,y,x) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${z}/${y}/${x}`},
  usgsimg: {key:"u", max:16, url:(z,y,x) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`},
};
const ATTR = {current:"Imagery © OGRIP OSIP", osip3:"Imagery © OGRIP OSIP III", street:"USGS The National Map", none:""};
const LMIN = {soils:15, townships:9.5, roads:14, parcels:16, row:16, contours:16, parcelLabels:17.6};
const DZ = {soils:15, townships:9, roads:14, parcels:15, row:15};

const cv = $("cv"); let ctx = cv.getContext("2d");
let W = 300, H = 300, DPR = 1, view = {cx:(OHIO[0]+OHIO[2])/2, cy:(OHIO[1]+OHIO[3])/2, z:7}, raf = 0, homeDone = false;
const resAt = z => 2*O/(256*2**z);
const ext = () => { const r = resAt(view.z); return [view.cx - W/2*r, view.cy - H/2*r, view.cx + W/2*r, view.cy + H/2*r]; };
/* the map underneath (photo, contours, parcels, labels…) is kept as a picture; while you draw or drag, only your
   own items are redrawn on top of it, which keeps moving things smooth */
let baseOK = false, baseKey = "", baseC = null, basePlaced = [], baseView = null, lastFull = 0, lastMove = 0, settleT = 0;
const schedule = () => { baseOK = false; if(!raf) raf = requestAnimationFrame(render); pvTouch(); };
/* panning / zooming: slide and scale the last map picture instantly, and redraw the full map at most ~5 times a second
   while moving, plus once when you stop — so moving the map stays smooth however much is on it */
const scheduleView = () => { lastMove = performance.now(); if(!raf) raf = requestAnimationFrame(render); pvTouch(); };
const scheduleItems = () => { if(!raf) raf = requestAnimationFrame(render); };
function resize(){ const b = $("map").getBoundingClientRect(); W = Math.max(50, b.width); H = Math.max(50, b.height); DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(W*DPR); cv.height = Math.round(H*DPR);
  if(!homeDone){ homeDone = true; startView(); } else changed(); }
/* how much of the map's left side is covered by a panel (Job info, or the side panel on tablets and computers): fit centres things in the rest */
function mapCoverLeft(){ let l = 0; const m = document.getElementById("map"); if(!m) return 0; const mr = m.getBoundingClientRect();
  for(const e of [document.querySelector("#jobDlg:not([hidden]) .dbox"), document.querySelector("#sheet")]){ if(!e || !e.getClientRects().length || getComputedStyle(e).visibility === "hidden") continue;   // (the panel is position:fixed, so offsetParent was always null)
    const r = e.getBoundingClientRect(); if(r.width && r.left - mr.left < 40 && r.right - mr.left < W*0.7 && r.bottom - r.top > H*0.5) l = Math.max(l, r.right - mr.left); }
  return l; }
/* …and the right side: the job details panel / docked soil log on computers (user, 2026-12-04: Fit put things behind it) */
function mapCoverRight(){ let l = 0; const m = document.getElementById("map"); if(!m) return 0; const mr = m.getBoundingClientRect();
  for(const e of [document.getElementById("oRight"), document.querySelector(".finv.dock:not([hidden])")]){ if(!e || e.hidden || !e.getClientRects().length || getComputedStyle(e).visibility === "hidden") continue;
    const r = e.getBoundingClientRect(); if(r.width && mr.right - r.right < 40 && r.left - mr.left > W*0.3 && r.bottom - r.top > H*0.5) l = Math.max(l, mr.right - r.left); }
  return l; }
function fit(b, maxZ = 19, pad = 40){
  const cov = mapCoverLeft(), cr = mapCoverRight(), w = W - cov - cr;
  const zx = Math.log2(2*O/256*Math.max(50, w - 2*pad)/Math.max(1, b[2]-b[0])), zy = Math.log2(2*O/256*Math.max(50, H - 2*pad)/Math.max(1, b[3]-b[1]));
  const z = Math.max(5, Math.min(maxZ, zx, zy));
  view = {cx:(b[0]+b[2])/2 - (cov - cr)/2*resAt(z), cy:(b[1]+b[3])/2, z}; changed(); }
function zoomAbout(px, py, dz){
  const r = resAt(view.z), e = ext(), wx = e[0] + px*r, wy = e[3] - py*r;
  const z = Math.max(5, Math.min(22, view.z + dz)), r2 = resAt(z);
  view = {cx: wx - (px - W/2)*r2, cy: wy + (py - H/2)*r2, z}; changedSoon(); }

/* ---------- tiles ---------- */
const tiles = new Map();
function tile(src, z, x, y){
  const k = src.key + z + "/" + x + "/" + y; let t = tiles.get(k);
  if(t){ tiles.delete(k); tiles.set(k, t); return t; }
  t = {ok:false, fail:false, img:new Image()};
  t.img.decoding = "async";
  t.img.onload = () => { t.ok = true; schedule(); }; t.img.onerror = () => { t.fail = true; schedule(); };
  t.img.src = src.url(z, y, x); tiles.set(k, t);
  if(tiles.size > 900){ const k0 = tiles.keys().next().value; tiles.delete(k0); }
  return t;
}
function drawTile(src, tz, tx, ty, sx, sy, sz, fb){
  const t = tile(src, tz, tx, ty);
  if(t.ok){ ctx.drawImage(t.img, sx, sy, sz + .6, sz + .6); return; }
  for(let up = 1; up <= 6 && tz - up >= 0; up++){
    const a = tiles.get(src.key + (tz-up) + "/" + (tx>>up) + "/" + (ty>>up));
    if(a && a.ok){ const f = 256/2**up; ctx.drawImage(a.img, (tx - ((tx>>up)<<up))*f, (ty - ((ty>>up)<<up))*f, f, f, sx, sy, sz + .6, sz + .6); break; }
  }
  if(t.fail && fb && tz <= fb.max) drawTile(fb, tz, tx, ty, sx, sy, sz, null);
}
function drawTiles(src, e, r, fb){
  // the Create map preview draws at the screen's full pixel density, so it asks for sharper (higher-zoom) photo tiles
  const boost = EXP && EXP.live ? Math.log2(Math.max(1, DPR)) + 0.25 : 0;
  const tz = Math.max(0, Math.min(src.max, Math.round(view.z + boost))), n = 2**tz, ts = 2*O/n;
  const x0 = Math.max(0, Math.floor((e[0]+O)/ts)), x1 = Math.min(n-1, Math.floor((e[2]+O)/ts));
  const y0 = Math.max(0, Math.floor((O-e[3])/ts)), y1 = Math.min(n-1, Math.floor((O-e[1])/ts));
  if((x1-x0+1)*(y1-y0+1) > 500) return;
  for(let ty = y0; ty <= y1; ty++) for(let tx = x0; tx <= x1; tx++)
    drawTile(src, tz, tx, ty, (-O + tx*ts - e[0])/r, (e[3] - (O - ty*ts))/r, ts/r, fb);
}

/* ---------- data stores & loading ---------- */
const store = {counties:new Map(), townships:new Map(), roads:new Map(), parcels:new Map(), row:new Map(), soils:new Map()};
const done = {townships:new Map(), roads:new Map(), parcels:new Map(), row:new Map(), soils:new Map()};
/* right-of-way comes from county GIS where the county publishes it (OGRIP has no statewide right-of-way layer) */
const ROW_SRC = [
  {county:"Holmes",    url:"https://services6.arcgis.com/JuJ3otBHQoYlrmJI/arcgis/rest/services/road_row/FeatureServer/0/query", note:"county, township, municipal and private roads (no state routes)"},
  {county:"Stark",     url:"https://scgisa.starkcountyohio.gov/arcgis/rest/services/Auditor/RightOfWay/MapServer/0/query"},
  {county:"Franklin",  url:"https://gis.franklincountyohio.gov/hosting/rest/services/ParcelFeatures/Parcel_Features/FeatureServer/6/query"},
  {county:"Cuyahoga",  url:"https://gis.cuyahogacounty.gov/server/rest/services/CCFO/Rights_of_Way_and_Platted_Centerlines/FeatureServer/23/query"},
];
function rowSourcesFor(b){   // b in web mercator; uses county outlines once they're loaded
  return ROW_SRC.filter(s => { for(const c of store.counties.values()) if(titleCase(c.a.name || "") === s.county) return vis(c.bb, b); return true; });
}
const rowLines = g => (g && (g.rings || g.paths) || []).map(p => p.map(q => [q[0], q[1]]));
const selected = new Map();
let lbrsOK = false, lbrsFails = 0, lbrsSkipUntil = 0, pending = 0, roadSrc = 0, marker = null, loadErr = "";
const retries = new Map();   // failed map tiles retry by themselves a few times
const env = (b, wkid) => ({geometry: JSON.stringify({xmin:b[0], ymin:b[1], xmax:b[2], ymax:b[3], spatialReference:{wkid}}),
  geometryType:"esriGeometryEnvelope", inSR: wkid, spatialRel:"esriSpatialRelIntersects"});
async function queryPaged(url, params, maxPages = 8, onPage){
  let out = [], off = 0;
  for(let p = 0; p < maxPages; p++){
    const j = await post(url, {...params, resultOffset: off, resultRecordCount: 2000});
    const f = j.features || []; out = out.concat(f); if(onPage){ onPage(f); schedule(); }
    if(!j.exceededTransferLimit || !f.length) break; off += f.length;
  }
  return out;
}
const bigRing = rings => { let b = rings[0]; for(const r of rings) if(Math.abs(ringArea(r)) > Math.abs(ringArea(b))) b = r; return b; };
function addPoly(map, id, a, rings){
  if(map.has(id) || !rings || !rings.length) return map.get(id);
  rings = rings.map(r => r.map(p => [p[0], p[1]]));
  const f = {id, a, rings, bb: bbox(rings), c: centroid(bigRing(rings))}; map.set(id, f); return f;
}
function pip(rings, x, y){ let inside = false;
  for(const r of rings) for(let i = 0, j = r.length - 1; i < r.length; j = i++){
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if((yi > y) !== (yj > y) && x < (xj - xi)*(y - yi)/(yj - yi) + xi) inside = !inside; }
  return inside; }
const LBRS = "https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_Statewide_LBRS_Centerlines/FeatureServer/0/query";
const LBRS_F = "objectid,str_pre,str_name,str_type,str_suffix,rd_num,jurisdic";
const roadName = a => a.str_name !== undefined
  ? ([a.str_pre, a.str_name, a.str_type, a.str_suffix].map(s => String(s||"").trim()).filter(Boolean).join(" ") || String(a.rd_num||"").trim())
  : [a.STREET_NAME ?? a.STREET_NAM ?? "", a.STREET_SUFFIX_CD ?? a.STREET_SUF ?? ""].map(s => String(s||"").trim()).filter(Boolean).join(" ");
/* ---- NRCS soil survey (SSURGO) map units: USDA Soil Data Access first, Esri's national copy as a backup ---- */
const SDA = "https://sdmdataaccess.sc.egov.usda.gov/tabular/post.rest";
const ESRI_SOILS = "https://landscape11.arcgis.com/arcgis/rest/services/USA_Soils_Map_Units/featureserver/0/query";
function wktRings(wkt){   // POLYGON / MULTIPOLYGON lon-lat text → rings in web mercator
  const out = [], re = /\(([^()]+)\)/g; let m;
  while((m = re.exec(wkt))) out.push(m[1].split(",").map(s => { const [lon, lat] = s.trim().split(/\s+/).map(Number); return toMerc(lon, lat); }));
  return out.filter(r => r.length > 2);
}
function interiorPoint(rings){   // a spot inside the polygon for its label: middle of the widest run across the shape
  const bb = bbox(rings); let best = null;
  for(const f of [0.5, 0.35, 0.65, 0.2, 0.8]){ const y = bb[1] + (bb[3]-bb[1])*f, xs = [];
    for(const r of rings) for(let i = 0, j = r.length - 1; i < r.length; j = i++){ const [x1, y1] = r[i], [x2, y2] = r[j];
      if((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1)*(x2 - x1)/(y2 - y1)); }
    xs.sort((a, b) => a - b);
    for(let i = 0; i + 1 < xs.length; i += 2){ const w = xs[i+1] - xs[i]; if(!best || w > best.w) best = {w, p: [(xs[i] + xs[i+1])/2, y]}; } }
  return best ? best.p : centroid(rings[0]);
}
/* the soil symbol always on screen (user, 2026-12-04): when the polygon's usual label spot is off screen, a spot inside the part of the
   polygon that is showing. Never in the middle of the page / screen (user, 2026-12-04: a big soil area got its symbol right in the
   centre, on top of the test holes): the middle 40 % each way is kept clear; the symbol goes off to the side, the left or right of the
   middle first (the page's corners hold the title, legend and scale). Only a small soil area that sits wholly in the middle is labelled there. */
function viewLabelPoint(s, e, r, mid = true){ const m = 40*r, x0 = e[0] + m, x1 = e[2] - m, vy0 = e[1] + m, vy1 = e[3] - m;   // mid = keep the middle clear
  const cx = (e[0] + e[2])/2, cy = (e[1] + e[3])/2, hw = mid ? (e[2] - e[0])*0.2 : 0, hh = mid ? (e[3] - e[1])*0.2 : 0, K = [cx - hw, cy - hh, cx + hw, cy + hh];
  const inK = (x, y) => x > K[0] && x < K[2] && y > K[1] && y < K[3];
  if(s.lab[0] >= x0 && s.lab[0] <= x1 && s.lab[1] >= vy0 && s.lab[1] <= vy1 && !inK(s.lab[0], s.lab[1])) return s.lab;
  const y0 = Math.max(vy0, s.bb[1]), y1 = Math.min(vy1, s.bb[3]); if(y1 <= y0) return null;
  let side = null, edge = null, any = null; const minW = 26*r;
  for(const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]){ const y = y0 + (y1 - y0)*f, xs = [];
    for(const rg of s.rings) for(let i = 0, j = rg.length - 1; i < rg.length; j = i++){ const [ax, ay] = rg[i], [bx, by] = rg[j];
      if((ay > y) !== (by > y)) xs.push(ax + (y - ay)*(bx - ax)/(by - ay)); }
    xs.sort((a, b) => a - b); const band = y > K[1] && y < K[3];
    for(let i = 0; i + 1 < xs.length; i += 2){ const a = Math.max(xs[i], x0), b = Math.min(xs[i+1], x1); if(b - a <= 0) continue;
      if(!any || b - a > any.w) any = {w: b - a, p: [(a + b)/2, y]};
      for(const [pa, pb] of band ? [[a, Math.min(b, K[0])], [Math.max(a, K[2]), b]] : [[a, b]]){ const w = pb - pa; if(w < minW) continue;
        const c = {w, p: [(pa + pb)/2, y]};
        if(!band && inK(c.p[0], c.p[1])) continue;
        if(band){ if(!side || w > side.w) side = c; } else if(!edge || w > edge.w) edge = c; } } }
  if(side) return side.p; if(edge) return edge.p;
  return any && any.w >= minW && (s.bb[0] > K[0] && s.bb[2] < K[2] && s.bb[1] > K[1] && s.bb[3] < K[3]) ? any.p : null; }
function addSoil(id, sym, name, drain, hydric, rings){
  if(store.soils.has(id) || !rings.length) return;
  store.soils.set(id, {id, sym: String(sym || "").trim(), name: String(name || "").trim(), drain: drain || "", hydric: hydric || "", rings, bb: bbox(rings), lab: interiorPoint(rings)});
}
async function fetchSoilsTile(te){
  const [w, s] = toLL(te[0], te[1]), [ea, n] = toLL(te[2], te[3]);
  const aoi = `POLYGON((${w} ${s}, ${ea} ${s}, ${ea} ${n}, ${w} ${n}, ${w} ${s}))`;
  const query = "SELECT P.mupolygonkey, M.musym, M.muname, A.drclassdcd, A.hydclprs, P.mupolygongeo.STAsText() " +
    "FROM mupolygon P INNER JOIN mapunit M ON P.mukey = M.mukey LEFT JOIN muaggatt A ON A.mukey = M.mukey " +
    `WHERE P.mupolygongeo.STIntersects(geometry::STGeomFromText('${aoi}', 4326)) = 1`;
  return cached("soils/" + Math.round(te[0]) + "/" + Math.round(te[1]), 60, async () => {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 45000);
      const r = await fetch(SDA, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({query, format: "JSON"}), signal: ac.signal}).finally(() => clearTimeout(t));
      if(!r.ok) throw new Error("Soil Data Access answered " + r.status);
      const j = await r.json(); return {data: (j.Table || []).map(row => ({id: "S" + row[0], sym: row[1], name: row[2], drain: row[3], hydric: row[4], wkt: row[5]}))};
    } catch(err){   // backup: Esri's copy of the same survey
      const fs = await queryPaged(ESRI_SOILS, {...env(te, 102100), where: "1=1", outFields: "*", returnGeometry: "true", outSR: 102100, geometryPrecision: 1}, 4);
      return {data: fs.map(f => { const a = f.attributes, g = k => a[k] ?? a[k.toUpperCase()] ?? a[k.toLowerCase()];
        return {id: "E" + (g("objectid") ?? g("OBJECTID") ?? g("fid")), sym: g("musym"), name: g("muname"), drain: g("drclassdcd"), hydric: g("hydclprs"), rings: f.geometry && f.geometry.rings}; })};
    }
  });
}
async function fetchLayerTile(name, te){
  const W102100 = 102100, tkey = name + "/" + Math.round(te[0]) + "/" + Math.round(te[1]);
  if(name === "soils"){ for(const s of await fetchSoilsTile(te)) addSoil(s.id, s.sym, s.name, s.drain, s.hydric, s.rings || wktRings(s.wkt || "")); return; }
  if(name === "parcels"){
    const fs = await cached(tkey, 14, async () => ({data: slim(await queryPaged(PARCELS, {...env(te, W102100), where:"1=1", outFields: FIELDS.join(","), returnGeometry:"true", outSR: W102100, geometryPrecision: 2}, 10))}));
    for(const f of fs) if(f.geometry) addPoly(store.parcels, f.attributes.OBJECTID, f.attributes, f.geometry.rings);
  } else if(name === "townships"){
    const fs = await cached(tkey, 90, async () => ({data: slim(await queryPaged(TWP, {...env(te, W102100), where:"1=1", outFields:"objectid,twp_name", returnGeometry:"true", outSR: W102100, maxAllowableOffset: 4, geometryPrecision: 1}, 3))}));
    for(const f of fs) if(f.geometry) addPoly(store.townships, f.attributes.objectid, f.attributes, f.geometry.rings);
  } else if(name === "roads"){
    // OGRIP statewide centerlines first; if that server is struggling, use ODOT's road inventory for this area and try OGRIP again a minute later
    const addLbrs = fs => { for(const f of fs){ if(!f.geometry || !f.geometry.paths) continue; const k = "L" + f.attributes.objectid;
        if(!store.roads.has(k)){ const paths = f.geometry.paths.map(p => p.map(q => [q[0], q[1]])); store.roads.set(k, {name: roadName(f.attributes), a: f.attributes, paths, bb: bbox(paths)}); } } };
    const addOdot = fs => { for(const f of fs){ if(!f.geometry || !f.geometry.paths) continue;
      const paths = f.geometry.paths.map(p => p.map(q => [q[0], q[1]])), k = (roadName(f.attributes) || "-") + "|" + paths[0][0].join(",");
      if(!store.roads.has(k)) store.roads.set(k, {name: roadName(f.attributes), a: f.attributes, paths, bb: bbox(paths)}); } };
    const hit = await IDB.get(tkey, 14*864e5);
    if(hit){ (hit.src === "L" ? addLbrs : addOdot)(hit.f); return; }
    let okHere = false;
    if(Date.now() >= lbrsSkipUntil){
      const add = fs => { for(const f of fs){ if(!f.geometry || !f.geometry.paths) continue; const k = "L" + f.attributes.objectid;
          if(!store.roads.has(k)){ const paths = f.geometry.paths.map(p => p.map(q => [q[0], q[1]])); store.roads.set(k, {name: roadName(f.attributes), a: f.attributes, paths, bb: bbox(paths)}); } } };
      try { const fs = await queryPaged(LBRS, {...env(te, W102100), where:"1=1", outFields: LBRS_F, returnGeometry:"true", outSR: W102100, geometryPrecision: 1}, 8, add);
        lbrsFails = 0; lbrsOK = true; okHere = true; if(fs.length){ IDB.put(tkey, {src:"L", f: slim(fs)}); return; }
      } catch(e){ lbrsFails++; if(lbrsFails >= 3){ lbrsSkipUntil = Date.now() + 60000; lbrsFails = 0; } } }
    let feats = null, lastErr; const keepOdot = okHere;
    for(let i = 0; i < ROADS.length; i++){
      try { feats = await queryPaged(ROADS[i], {...env(te, W102100), where:"1=1", outFields:"*", returnGeometry:"true", outSR: W102100, geometryPrecision: 1}, 6); break; }
      catch(e){ lastErr = e; } }
    if(!feats) throw lastErr || new Error("roads unavailable");
    addOdot(feats); if(keepOdot) IDB.put(tkey, {src:"O", f: slim(feats)});   // only save ODOT roads when OGRIP really had none here
  }
}
let active = 0; const queue = [];
const SKIP = new Error("skipped");   // tile you panned away from before it started: dropped, reloads if you come back
const stillWanted = (name, te) => { if(typeof PV !== "undefined" && PV.open) return true;
  const e = ext(), m = (e[2]-e[0])*0.5; return view.z >= LMIN[name] - 0.5 && vis(te, [e[0]-m, e[1]-m, e[2]+m, e[3]+m]); };
const runQueue = () => { while(active < 6 && queue.length){ const job = queue.shift(); active++; job().finally(() => { active--; runQueue(); }); } };
function loadVisible(){
  const e = ext(), on = id => $(id).checked;
  const want = [];
  if(on("L_townships") || on("T_twp")) want.push("townships");
  if(on("L_roads") || on("L_row")) want.push("roads");
  if(on("L_parcels")) want.push("parcels");
  if(on("L_soils")) want.push("soils");
  if(on("L_row") && view.z >= LMIN.row){
    const ts = 2*O/2**DZ.row, x0 = Math.floor((e[0]+O)/ts), x1 = Math.floor((e[2]+O)/ts), y0 = Math.floor((O-e[3])/ts), y1 = Math.floor((O-e[1])/ts);
    if((x1-x0+1)*(y1-y0+1) <= 40) for(let ty = y0; ty <= y1; ty++) for(let tx = x0; tx <= x1; tx++){
      const te = [-O + tx*ts, O - (ty+1)*ts, -O + (tx+1)*ts, O - ty*ts];
      for(const s of rowSourcesFor(te)){ const k = s.county + "/" + tx + "/" + ty; if(done.row.has(k)) continue;
        done.row.set(k, "loading"); pending++; busy();
        queue.push(() => queryPaged(s.url, {...env(te, 102100), where:"1=1", outFields:"OBJECTID", returnGeometry:"true", outSR: 102100}, 6)
          .then(fs => { for(const f of fs){ const lines = rowLines(f.geometry); if(!lines.length) continue; const id = s.county + ":" + (f.attributes.OBJECTID ?? f.attributes.objectid);
              if(!store.row.has(id)) store.row.set(id, {lines, bb: bbox(lines)}); } done.row.set(k, "done"); })
          .catch(err => { done.row.delete(k); reportErr(s.county + " right-of-way: " + err.message); })
          .finally(() => { pending--; busy(); schedule(); }));
      } }
  }
  for(const name of want){
    if(view.z < LMIN[name]) continue;
    const ts = 2*O/2**DZ[name];
    const x0 = Math.floor((e[0]+O)/ts), x1 = Math.floor((e[2]+O)/ts), y0 = Math.floor((O-e[3])/ts), y1 = Math.floor((O-e[1])/ts);
    if((x1-x0+1)*(y1-y0+1) > 40) continue;
    const cx = (x0+x1)/2, cy = (y0+y1)/2, cells = [];
    for(let ty = y0; ty <= y1; ty++) for(let tx = x0; tx <= x1; tx++) cells.push([tx, ty]);
    cells.sort((a, b) => Math.hypot(a[0]-cx, a[1]-cy) - Math.hypot(b[0]-cx, b[1]-cy));   // middle of the screen first
    for(const [tx, ty] of cells){
      const k = tx + "/" + ty; if(done[name].has(k)) continue;
      done[name].set(k, "loading"); pending++; busy();
      const te = [-O + tx*ts, O - (ty+1)*ts, -O + (tx+1)*ts, O - ty*ts];
      queue.push(() => (stillWanted(name, te) ? fetchLayerTile(name, te) : Promise.reject(SKIP)).then(() => { done[name].set(k, "done"); retries.delete(name + k); })
        .catch(err => { done[name].delete(k); if(err === SKIP) return; const n = (retries.get(name + k) || 0) + 1; retries.set(name + k, n);
          if(n <= 3) setTimeout(() => { (typeof PV !== "undefined" && PV.open) ? pvLoad() : loadVisible(); }, 3000*n); else reportErr(name + ": " + err.message); })
        .finally(() => { pending--; busy(); schedule(); }));
    }
  }
  runQueue();
}
async function loadCounties(){
  pending++; busy();
  try { const fs = await cached("counties", 180, async () => ({data: slim(await queryPaged(COUNTY, {where:"1=1", outFields:"objectid,name,state_plane", returnGeometry:"true", outSR: 102100, maxAllowableOffset: 25, geometryPrecision: 0}, 2))}));
    for(const f of fs) if(f.geometry) addPoly(store.counties, f.attributes.objectid, f.attributes, f.geometry.rings); }
  catch(e){ reportErr("counties: " + e.message); }
  pending--; busy(); schedule(); updateExtInfo();
}
let demComp = "LZ77", demCompOK = false;
async function fetchDEMgrid(box, sr, maxDim, minCell, signal, tile){
  const sx = box[2]-box[0], sy = box[3]-box[1], cell = Math.max(minCell, Math.max(sx, sy)/maxDim);
  const w = Math.round(sx/cell) + 1, h = Math.round(sy/cell) + 1, x0 = box[0], y1 = box[3];
  const bb = [x0 - cell/2, y1 - (h-0.5)*cell, x0 + (w-0.5)*cell, y1 + cell/2];
  const get = async comp => { const r = await fetch(DEM, {method:"POST", signal, body: new URLSearchParams({bbox: bb.join(","), bboxSR: sr, imageSR: sr, size: `${w},${h}`,
      format:"tiff", pixelType:"F32", noData:"-9999", compression: comp, interpolation:"RSP_BilinearInterpolation", f:"image"})});
    if(!r.ok) throw new Error("Elevation service answered " + r.status);
    const buf = await r.arrayBuffer();
    if(new Uint8Array(buf, 0, 1)[0] === 123){ const j = JSON.parse(new TextDecoder().decode(buf)); throw new Error("Elevation service: " + ((j.error && j.error.message) || "error")); }
    return decodeTiff(buf); };
  const dkey = "dem/" + sr + "/" + bb.map(v => v.toFixed(1)).join(",") + "/" + w + "x" + h;
  const hit = await IDB.get(dkey, 180*864e5); if(hit) return hit;
  let t;
  if(tile && location.protocol.startsWith("http")) try {   // our own copy first (worker/dem.js) — much faster than the USGS service; falls back to it
    const r = await fetch(`/api/dem/${tile.join("/")}`, {signal});
    if(r.ok){ const tt = await decodeTiff(await r.arrayBuffer()); if(tt && tt.w === Math.round(sx/cell) + 1 && tt.h === Math.round(sy/cell) + 1) t = tt; } } catch(e){ if(e.name === "AbortError") throw e; }
  if(!t) try { t = await get(demComp); if(demComp !== "None") demCompOK = true; }
  catch(e){ if(demComp === "None" || e.name === "AbortError" || (e instanceof TypeError && demCompOK)) throw e;
    t = await get("None"); demComp = "None"; }   // compressed never worked here: use uncompressed from now on   // server/decoder didn't like compression
  const z = new Float32Array(t.w*t.h);
  for(let i = 0; i < z.length; i++){ const v = t.data[i]; z[i] = (isFinite(v) && v > -1000) ? v/US_FT : NaN; }
  const out = {w: t.w, h: t.h, x0, y1, cell, z}; IDB.put(dkey, out); return out;
}
const majorOf = (elev, cint) => { const q = elev/(cint*5); return Math.abs(q - Math.round(q)) < 1e-6; };
/* contours come in tiles: 256 cells a side (+ a small skirt so smoothing matches across edges), detail follows the zoom,
   tiles load in parallel and stay cached while you pan around */
const CT = new Map(), CT_N = 384, CT_PAD = 6;
const contourDz = () => Math.max(13, Math.min(16, Math.floor(view.z) - 2));   // ~4 tiles cover the screen
let demActive = 0; const demQueue = [];
const runDem = () => { while(demActive < 4 && demQueue.length){ const job = demQueue.shift(); demActive++; job().finally(() => { demActive--; runDem(); }); } };
const ctKey = () => $("cint").value + "|" + $("smooth").value;
const ctRange = (dz, e) => { const ts = 2*O/2**dz; return {ts, x0: Math.floor((e[0]+O)/ts), x1: Math.floor((e[2]+O)/ts), y0: Math.floor((O-e[3])/ts), y1: Math.floor((O-e[1])/ts)}; };
function crop(g, p){ const w = g.w - 2*p, h = g.h - 2*p, z = new Float32Array(w*h);
  for(let j = 0; j < h; j++) z.set(g.z.subarray((j+p)*g.w + p, (j+p)*g.w + p + w), j*w);
  return {w, h, z, cell: g.cell, x0: g.x0 + p*g.cell, y1: g.y1 - p*g.cell}; }
function loadContoursView(){
  if(!$("L_contours").checked || view.z < LMIN.contours) return;
  const dz = contourDz(), key = ctKey(), cint = parseFloat($("cint").value), sm = +$("smooth").value, R = ctRange(dz, grow(ext(), 0));
  if((R.x1-R.x0+1)*(R.y1-R.y0+1) > 16) return;
  demQueue.length = 0;   // drop tiles queued for places you've already left
  const cx = (R.x0+R.x1)/2, cy = (R.y0+R.y1)/2, want = [];
  for(let ty = R.y0; ty <= R.y1; ty++) for(let tx = R.x0; tx <= R.x1; tx++) want.push([tx, ty]);
  want.sort((a, b) => Math.hypot(a[0]-cx, a[1]-cy) - Math.hypot(b[0]-cx, b[1]-cy));   // middle of the screen first
  for(const [tx, ty] of want){
    const k = `${dz}/${tx}/${ty}|${key}`, old = CT.get(k);
    if(old && old.state === "done"){ CT.delete(k); CT.set(k, old); continue; }
    if(old && old.state === "queued") CT.delete(k);
    else if(old && old.state === "loading") continue;
    else if(old && old.state === "failed" && (old.tries >= 3 || Date.now() - old.at < 6000*old.tries)) continue;
    const tries = old && old.state === "failed" ? old.tries : 0;
    CT.set(k, {state:"queued"});
    const cell = R.ts/CT_N, te = [-O + tx*R.ts, O - (ty+1)*R.ts, -O + (tx+1)*R.ts, O - ty*R.ts];
    const box = [te[0] - CT_PAD*cell, te[1] - CT_PAD*cell, te[2] + CT_PAD*cell, te[3] + CT_PAD*cell];
    demQueue.push(() => { if(!CT.has(k) || CT.get(k).state !== "queued") return Promise.resolve();
      CT.set(k, {state:"loading"}); pending++; busy();
      return fetchDEMgrid(box, 102100, CT_N + 2*CT_PAD, cell, undefined, [dz, tx, ty]).then(g => {
        const gg = crop(sm ? smoothGrid(g, sm) : g, CT_PAD);
        const lines = contourGrid(gg, cint).map(c => ({...c, major: majorOf(c.elev, cint), bb: bbox([c.pts])}));
        CT.set(k, {state:"done", dz, ext: te, key, lines}); ctFill.clear();
        for(const m of [...errs]) if(m.startsWith("contours:")) errs.delete(m); })
      .catch(err => { if(/interval is too small/.test(err.message)) CT.set(k, {state:"done", dz, ext: te, key, lines: []});
          else { CT.set(k, {state:"failed", at: Date.now(), tries: tries + 1}); reportErr("contours: " + err.message + (tries + 1 < 3 ? " — retrying" : ""));
            if(tries + 1 < 3) setTimeout(loadContoursView, 6500*(tries + 1)); } })
      .finally(() => { pending--; busy(); schedule(); }); });
  }
  while(CT.size > 400){ const k0 = CT.keys().next().value; if(CT.get(k0).state !== "done") break; CT.delete(k0); }
  runDem();
}
let gen = null, genCtl = null;   // generated contours: {ext, cint, sm, lines}
function clipLine(pts, b){   // cut a contour to a rectangle; returns the pieces inside it
  const out = []; let cur = null;
  for(let i = 1; i < pts.length; i++){
    let [x0, y0] = pts[i-1], [x1, y1] = pts[i], t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0; let ok = true;
    for(const [p, q] of [[-dx, x0 - b[0]], [dx, b[2] - x0], [-dy, y0 - b[1]], [dy, b[3] - y0]]){
      if(p === 0){ if(q < 0){ ok = false; break; } continue; }
      const t = q/p; if(p < 0){ if(t > t1){ ok = false; break; } if(t > t0) t0 = t; } else { if(t < t0){ ok = false; break; } if(t < t1) t1 = t; } }
    if(!ok){ cur = null; continue; }
    const a = [x0 + t0*dx, y0 + t0*dy], c = [x0 + t1*dx, y0 + t1*dy];
    if(!cur || t0 > 0){ cur = [a]; out.push(cur); }
    cur.push(c); if(t1 < 1) cur = null;
  }
  return out.filter(p => p.length > 1);
}
function contourLinesReady(e){   // every tile at the current detail level already built? then those exact lines (what the preview shows)
  const dz = contourDz(), key = ctKey(), R = ctRange(dz, e), out = [];
  for(let ty = R.y0; ty <= R.y1; ty++) for(let tx = R.x0; tx <= R.x1; tx++){ const t = CT.get(`${dz}/${tx}/${ty}|${key}`);
    if(!t || t.state !== "done") return null; out.push(...t.lines); }
  return out;
}
const ctFill = new Map();   // hole tile -> clipped stand-in lines from another detail level
function contourLinesTiled(e){   // lines to draw now: current detail level; where a tile isn't loaded yet, borrow ONE other cached level, cut to that tile so nothing doubles up
  const dz = contourDz(), key = ctKey(), R = ctRange(dz, e), out = [];
  for(let ty = R.y0; ty <= R.y1; ty++) for(let tx = R.x0; tx <= R.x1; tx++){ const t = CT.get(`${dz}/${tx}/${ty}|${key}`);
    if(t && t.state === "done"){ out.push(...t.lines); continue; }
    const h = [-O + tx*R.ts, O - (ty+1)*R.ts, -O + (tx+1)*R.ts, O - ty*R.ts];
    let best = null;   // nearest detail level that has this whole spot loaded
    for(const s of CT.values()) if(s.state === "done" && s.key === key && s.dz !== dz && vis(s.ext, h)){
      const d = Math.abs(s.dz - dz) + (s.dz < dz ? 0 : 0.5);
      if(!best || d < best.d) best = {d, lv: s.dz}; }
    if(!best) continue;
    const fk = `${dz}/${tx}/${ty}|${key}|${best.lv}`;
    let lines = ctFill.get(fk);
    if(!lines){ lines = [];
      for(const s of CT.values()) if(s.state === "done" && s.key === key && s.dz === best.lv && vis(s.ext, h))
        for(const c of s.lines) if(vis(c.bb, h)) for(const pts of clipLine(c.pts, h)) lines.push({...c, pts, bb: bbox([pts])});
      ctFill.set(fk, lines); while(ctFill.size > 64) ctFill.delete(ctFill.keys().next().value); }
    out.push(...lines);
  }
  return out;
}

/* ---------- drawing ---------- */
const aerialBase = () => { const b = basemap(); return b === "current" || b === "osip3"; };
const PAL = {aerial:{parcel:"rgba(255,255,255,.9)", road:"#000000", row:"#000000", twp:"#e879f9", cty:"#ffffff", ctyHalo:"rgba(0,0,0,.55)", topo:"#f0a84e", sel:"#ff3b30", text:"#ffffff", halo:"rgba(0,0,0,.8)"},
             light:{parcel:"#6b7280", road:"#000000", row:"#000000", twp:"#a21caf", cty:"#15803d", ctyHalo:"rgba(255,255,255,.8)", topo:"#b0763a", sel:"#e11d48", text:"#111827", halo:"rgba(255,255,255,.92)"}};
const vis = (bb, e) => !(bb[2] < e[0] || bb[0] > e[2] || bb[3] < e[1] || bb[1] > e[3]);
function trace(lines, e, r, close){
  for(const ln of lines){ for(let i = 0; i < ln.length; i++){ const sx = (ln[i][0]-e[0])/r, sy = (e[3]-ln[i][1])/r; i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); } if(close) ctx.closePath(); } }
function stroke(color, width, dash){ ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.stroke(); }
let placed = [];
function label(lines, x, y, o = {}){
  if(typeof lines === "string") lines = [lines];
  lines = lines.filter(Boolean); if(!lines.length) return false;
  const size = o.size || 12, lh = size*1.2, font = `${o.bold ? 700 : 500} ${size}px Figtree, system-ui, sans-serif`;
  ctx.font = font; const w = Math.max(...lines.map(l => ctx.measureText(l).width)), h = lh*lines.length;
  const ang = o.angle || 0, ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang));
  const bw = w*ca + h*sa + 6, bh = w*sa + h*ca + 6, box = [x - bw/2, y - bh/2, x + bw/2, y + bh/2];
  if(box[2] < 0 || box[0] > W || box[3] < 0 || box[1] > H) return false;
  if(!o.force) for(const p of placed) if(!(box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3])) return false;
  placed.push(box);
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  ctx.lineWidth = 3.2; ctx.strokeStyle = o.halo; ctx.fillStyle = o.color;
  lines.forEach((l, i) => { const ly = (i - (lines.length-1)/2)*lh; ctx.strokeText(l, 0, ly); ctx.fillText(l, 0, ly); });
  ctx.restore(); return true;
}
const readable = a => { while(a > Math.PI/2) a -= Math.PI; while(a < -Math.PI/2) a += Math.PI; return a; };

/* contour labels as a "ladder": one straight line across the map, running uphill (perpendicular to the
   general direction of the contours). Each elevation is labeled once, where its line crosses the ladder.
   When two labels would touch, the second steps over to a parallel lane, alternating the same way each time. */
function contourLadder(CL, e, r, style){
  const segs = []; let c2 = 0, s2 = 0;
  for(const c of CL){
    if(!c.major || !vis(c.bb, e) || c.pts.length < 2) continue;
    if(c.len === undefined){ let L = 0; for(let i = 0; i < c.pts.length - 1; i++) L += Math.hypot(c.pts[i+1][0]-c.pts[i][0], c.pts[i+1][1]-c.pts[i][1]); c.len = L; }
    if(c.len*kft(c.pts[0][1]) < 50) continue;                       // ignore tiny loops
    for(let i = 0; i < c.pts.length - 1; i++){
      const a = [(c.pts[i][0]-e[0])/r, (e[3]-c.pts[i][1])/r], b = [(c.pts[i+1][0]-e[0])/r, (e[3]-c.pts[i+1][1])/r];
      if(Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > W || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > H) continue;
      const dx = b[0]-a[0], dy = b[1]-a[1], len = Math.hypot(dx, dy); if(len < 1e-6) continue;
      const th = Math.atan2(dy, dx); c2 += len*Math.cos(2*th); s2 += len*Math.sin(2*th);
      segs.push({a, b, elev: c.elev, ang: th, cl: c});
    }
  }
  if(!segs.length) return;
  const along = Math.atan2(s2, c2)/2, vx = Math.cos(along), vy = Math.sin(along), ux = -vy, uy = vx;   // v: contour direction, u: uphill ladder
  const txtOf = el => Number.isInteger(el) ? String(el) : el.toFixed(1);
  ctx.font = `500 ${style.size}px Figtree, system-ui, sans-serif`;
  const lane = Math.max(48, ctx.measureText("0000").width + 22), edge = 26;
  let x0 = 0, y0 = 0, x1 = W, y1 = H;                     // on screen, keep the ladder in the part of the map you can see
  if(!EXP){ const sr = sheet.getBoundingClientRect(), tb = $("toolbar").getBoundingClientRect();
    y0 = tb.bottom; x1 = $("layersBtn").getBoundingClientRect().left - 4; if(wide()) x0 = sr.right; else y1 = Math.min(H, sr.top); }
  const cx = (x0 + x1)/2, cy = (y0 + y1)/2;
  const hitsOn = off => {   // where the ladder lane (offset sideways by `off`) crosses each contour; nearest crossing to the middle per elevation
    const ox = cx + vx*off, oy = cy + vy*off, best = new Map();
    for(const sg of segs){
      const dx = sg.b[0]-sg.a[0], dy = sg.b[1]-sg.a[1], den = ux*dy - uy*dx; if(Math.abs(den) < 1e-9) continue;
      const wx = sg.a[0]-ox, wy = sg.a[1]-oy, t = (wx*dy - wy*dx)/den, k = (wx*uy - wy*ux)/den;
      if(k < 0 || k > 1) continue;
      const x = ox + ux*t, y = oy + uy*t; if(x < x0 + edge || x > x1 - edge || y < y0 + edge || y > y1 - edge) continue;
      const prev = best.get(sg.elev), len = sg.cl.len;   // label the longest line at this elevation, nearest the middle
      if(!prev || len > prev.len*1.05 || (len >= prev.len*0.95 && Math.abs(t) < Math.abs(prev.t))) best.set(sg.elev, {t, x, y, ang: sg.ang, elev: sg.elev, len});
    }
    return best;
  };
  const L0 = hitsOn(-lane/2), L1 = hitsOn(lane/2);
  const extent = h => { const s = txtOf(h.elev), w = ctx.measureText(s).width + 6, hh = style.size*1.2 + 4, d = h.ang - along;
    return Math.abs(Math.cos(d))*hh + Math.abs(Math.sin(d))*w; };
  const order = [...L0.values()].concat([...L1.values()].filter(h => !L0.has(h.elev))).sort((p, q) => p.t - q.t);
  const last = [null, null], done = new Set();
  for(const h0 of order){
    let placedOn = -1;
    for(const ln of [0, 1]){
      const h = (ln === 0 ? L0 : L1).get(h0.elev); if(!h) continue;
      const p = last[ln]; if(p && h.t - p.t < (extent(h) + extent(p))/2 + 4) continue;
      // keep lanes from crowding each other too: the other lane's last label must not overlap either
      const o = last[1 - ln]; if(o && Math.hypot(h.x - o.x, h.y - o.y) < Math.max(extent(h), extent(o))*0.9) continue;
      if(label(txtOf(h.elev), h.x, h.y, {...style, angle: readable(h.ang)})){ last[ln] = h; placedOn = ln; break; }
    }
    if(placedOn >= 0) done.add(h0.elev);
  }
  // elevations the ladder never crosses (e.g. a contour only in a corner): one label on that line, in a clear spot
  const byElev = new Map();
  for(const sg of segs){ const mx = (sg.a[0]+sg.b[0])/2, my = (sg.a[1]+sg.b[1])/2;
    if(done.has(sg.elev) || mx < x0 + edge || mx > x1 - edge || my < y0 + edge || my > y1 - edge) continue;
    const L = byElev.get(sg.elev) || []; L.push({sg, mx, my}); byElev.set(sg.elev, L); }
  for(const [elev, list] of byElev){
    const top = Math.max(...list.map(o => o.sg.cl.len)), on = list.filter(o => o.sg.cl.len >= top*0.95);
    const mid = Math.floor(on.length/2), tryOrder = on.map((o, i) => [Math.abs(i - mid), o]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
    for(let k = 0; k < Math.min(tryOrder.length, 40); k += Math.max(1, Math.floor(tryOrder.length/12))){
      const o = tryOrder[k]; if(label(txtOf(elev), o.mx, o.my, {...style, angle: readable(o.sg.ang)})) break; }
  }
}
function twpOf(f){
  if(f.a._twp !== undefined) return f.a._twp;
  for(const t of store.townships.values()) if(f.c[0] >= t.bb[0] && f.c[0] <= t.bb[2] && f.c[1] >= t.bb[1] && f.c[1] <= t.bb[3] && pip(t.rings, f.c[0], f.c[1])) return (f.a._twp = t.a.twp_name || "");
  return "";
}
/* Job info tab (user, 2026-12-03 night): every parcel in view is labelled inside with its owner, address and parcel # (the job's own in bold).
   Owner names come from ODNR's statewide parcels (county copies from 2023), fetched in one request per county for what's on screen. */
const JOB_OWN = new Map(); let jobOwnWant = new Map(), jobOwnT = 0;
function jobParcelLabels(e, r, L){
  const fs = [...store.parcels.values()].filter(f => vis(f.bb, e) && (f.bb[2]-f.bb[0])/r >= 70 && (f.bb[3]-f.bb[1])/r >= 34);
  fs.sort((a, b) => (selected.has(b.id) ? 1 : 0) - (selected.has(a.id) ? 1 : 0));
  const cover = typeof mapCoverLeft === "function" ? mapCoverLeft() : 0;
  for(const f of fs){ const a = f.a, k = String(a.County || "").toUpperCase() + "|" + (a.LocalParcelID || ""), own = JOB_OWN.get(k);
    if(own === undefined && a.County && a.LocalParcelID){ if(!jobOwnWant.has(a.County)) jobOwnWant.set(a.County, new Set()); jobOwnWant.get(a.County).add(String(a.LocalParcelID)); }
    const street = typeof situsParts === "function" ? situsParts(a.SitusAddressAll).street : clean(a.SitusAddressAll), sel = selected.has(f.id);
    let x = (f.c[0]-e[0])/r; const xr = (f.bb[2]-e[0])/r;
    if(x < cover + 70 && xr > cover + 110) x = (cover + Math.min(xr, W))/2;   // half under Job info: label the part you can see
    label([own || "", street], x, (e[3]-f.c[1])/r, {...L, size: sel ? 13 : 11.5, bold: sel, force: sel}); }
  if(jobOwnWant.size){ clearTimeout(jobOwnT); jobOwnT = setTimeout(jobOwnFetch, 350); } }
async function jobOwnFetch(){ const want = jobOwnWant; jobOwnWant = new Map();
  for(const [county, pins] of want){ const list = [...pins].filter(p => !JOB_OWN.has(String(county).toUpperCase() + "|" + p)).slice(0, 150); if(!list.length) continue;
    for(const p of list) JOB_OWN.set(String(county).toUpperCase() + "|" + p, "");   // asked (blank until the answer comes)
    try { const j = await post(ODNR_PARCELS, {where: `${odnrCounty(county)} AND PIN IN (${list.map(p => "'" + sq(p) + "'").join(",")})`, outFields: "PIN,OWNER1", returnGeometry: "false", resultRecordCount: 200});
      for(const ft of j.features || []){ const a = ft.attributes || {}; if(a.PIN && a.OWNER1) JOB_OWN.set(String(county).toUpperCase() + "|" + a.PIN, ownerName(a.OWNER1)); } } catch(err){}
  }
  schedule(); }
function parcelLines(a, twp){
  const on = id => $(id).checked, out = [];
  if(on("T_owner") && a._owner) out.push(a._owner);
  if(on("T_ppn") && a.LocalParcelID) out.push(a.LocalParcelID);
  if(on("T_addr") && clean(a.SitusAddressAll)) out.push(clean(a.SitusAddressAll));
  if(on("T_mail") && clean(a.MailAddressAll)) out.push("Mail: " + clean(a.MailAddressAll));
  if(on("T_acres") && a.LandArea != null) out.push(Number(a.LandArea).toFixed(3) + " ac");
  if(on("T_twp")){ const t = twp ? (/township$/i.test(twp) ? twp : twp + " Twp") : ""; const s = [a.County ? titleCase(a.County) + " Co." : "", t].filter(Boolean).join(", "); if(s) out.push(s); }
  return out;
}
function render(){
  raf = 0; placed = [];
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const bm = basemap(), aer = aerialBase(), P = aer ? PAL.aerial : PAL.light, e = ext(), r = resAt(view.z), on = id => $(id).checked;
  const key = [view.cx, view.cy, view.z, W, H, DPR].join("|");
  if(!EXP && baseOK && baseKey === key && baseC){   // fast path: reuse the map picture, redraw only items
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(baseC, 0, 0); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    placed = basePlaced.slice(); drawItems(e, r); drawScale(r, aer); return; }
  const now = performance.now();
  if(!EXP && baseC && baseView && baseView.W === W && baseView.H === H && baseView.DPR === DPR && now - lastMove < 300 && now - lastFull < 200
     && Math.abs(view.z - baseView.z) < 2.5){   // moving: shift/scale the last picture
    const rB = resAt(baseView.z), eB = [baseView.cx - W/2*rB, baseView.cy - H/2*rB, baseView.cx + W/2*rB, baseView.cy + H/2*rB];
    ctx.fillStyle = aer ? "#2a3036" : "#eef0f2"; ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(baseC, (eB[0]-e[0])/r, (e[3]-eB[3])/r, W*rB/r, H*rB/r);
    placed = []; drawItems(e, r); drawScale(r, aer);
    clearTimeout(settleT); settleT = setTimeout(() => { baseOK = false; if(!raf) raf = requestAnimationFrame(render); }, 160);
    return; }
  ctx.fillStyle = aer ? "#2a3036" : "#eef0f2"; ctx.fillRect(0, 0, W, H);
  if(EXP && !EXP.live){ if(EXP.bg) ctx.drawImage(EXP.bg, 0, 0, W, H); }
  else if(EXP && EXP.bg) ctx.drawImage(EXP.bg, 0, 0, W, H);   // preview: full-resolution photo for this exact page, once it has arrived
  else if(bm !== "none"){
    if(aer && view.z < 11) drawTiles(BASEMAPS.usgsimg, e, r, null);
    drawTiles(BASEMAPS[bm], e, r, aer ? BASEMAPS.usgsimg : null);
  }
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  // contours
  const CL = EXP && !EXP.live ? EXP.contours : (on("L_contours") && view.z >= LMIN.contours ? contourLinesTiled(e) : []);
  if(CL.length){
    for(const major of [false, true]){ if(!major && EXP && PV.majorOnly) continue;   // the map sheet can show just the major contours (user)
      ctx.beginPath(); trace(CL.filter(c => c.major === major && vis(c.bb, e)).map(c => c.pts), e, r, false);
      stroke(P.topo, major ? 1.6 : .7); }
  }
  // NRCS soil survey boundaries
  if(on("L_soils") && view.z >= LMIN.soils){
    ctx.beginPath(); for(const s of store.soils.values()) if(vis(s.bb, e)) trace(s.rings, e, r, true);
    stroke("rgba(0,0,0,.5)", 3); stroke(aer ? "#ffe14d" : "#b45309", 1.4);
  }
  // parcels
  const owners = loadOwners();
  if(on("L_parcels") && view.z >= LMIN.parcels){
    ctx.beginPath(); for(const f of store.parcels.values()) if(vis(f.bb, e)) trace(f.rings, e, r, true); stroke(P.parcel, view.z > 18 ? 1.4 : 1);
  }
  // right-of-way & roads
  if(view.z >= LMIN.roads){
    const roads = [...store.roads.values()].filter(f => vis(grow(f.bb, 60), e));
    if(on("L_row") && view.z >= LMIN.row){
      ctx.beginPath(); for(const f of store.row.values()) if(vis(f.bb, e)) trace(f.lines, e, r, false);
      stroke(P.row, 1.4, [7, 5]);
    }
    if(on("L_roads")){ ctx.beginPath(); for(const f of roads) trace(f.paths, e, r, false); stroke(P.road, view.z > 17 ? 2.4 : 1.8); }
  }
  // boundaries
  if(on("L_townships") && view.z >= LMIN.townships){ ctx.beginPath(); for(const t of store.townships.values()) if(vis(t.bb, e)) trace(t.rings, e, r, true); stroke(P.twp, 1.6, [10, 4, 2, 4]); }
  if(on("L_counties")){ ctx.beginPath(); for(const c of store.counties.values()) if(vis(c.bb, e)) trace(c.rings, e, r, true); stroke(P.ctyHalo, 4.5); stroke(P.cty, 2); }
  // selection & marker
  const mapTab = typeof curMode === "function" && curMode() === "map";   // Create Map tab and the printed map (user): the subject parcel isn't pink —
  if(selected.size && (mapTab || EXP)){ ctx.beginPath(); for(const f of selected.values()) if(vis(f.bb, e)) trace(f.rings, e, r, true); stroke(P.parcel, 1.6); }   // just a parcel line
  else if(selected.size){ const field = !EXP && typeof curMode === "function" && curMode() !== "map";
    ctx.beginPath(); for(const f of selected.values()) if(vis(f.bb, e)) trace(f.rings, e, r, true); stroke("rgba(0,0,0,.35)", 4.6); stroke(SUBJECT, 2.6);
    if(field) jobPins(e, r); }
  if(marker && !EXP){ const sx = (marker[0]-e[0])/r, sy = (e[3]-marker[1])/r; ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI*2); ctx.fillStyle = "#ff3b30"; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff"; ctx.setLineDash([]); ctx.stroke(); }
  if(!EXP) drawMe(e, r);

  /* labels: most important first */
  const L = {color: P.text, halo: P.halo};
  const jobTab = !EXP && typeof curMode === "function" && curMode() === "job";
  const anyParcelLabel = !jobTab && ["T_ppn","T_owner","T_addr","T_mail","T_acres","T_twp"].some(on);
  if(jobTab && view.z >= 16.3) jobParcelLabels(e, r, L);   // Job info (user): owner, address and parcel # inside each parcel
  if(anyParcelLabel && view.z >= 15){
    for(const f of selected.values()){ f.a._owner = owners[ownerKey(f.a)] || "";
      label(parcelLines(f.a, twpOf(f)), (f.c[0]-e[0])/r, (e[3]-f.c[1])/r, {...L, size: 13, bold: true, force: true}); }
  }
  if(on("T_counties") && on("L_counties") && view.z < 11.5) for(const c of store.counties.values()){ if(!vis(c.bb, e)) continue;
    label(String(c.a.name || "").toUpperCase(), (c.c[0]-e[0])/r, (e[3]-c.c[1])/r, {...L, size: view.z < 8 ? 11 : 14, bold: true}); }
  if(on("T_townships") && on("L_townships") && view.z >= 10 && view.z < 16) for(const t of store.townships.values()){ if(!vis(t.bb, e)) continue;
    label(titleCase(t.a.twp_name || "") + " Twp", (t.c[0]-e[0])/r, (e[3]-t.c[1])/r, {...L, size: 13, bold: true, color: aer ? "#f5d0fe" : "#86198f"}); }
  if(on("T_roads") && on("L_roads") && view.z >= 15){
    // one name per road, placed on the part of that road closest to the middle of the map / page
    const RS = 15, cx = W/2, cy = H/2, byName = new Map();
    ctx.font = `700 ${RS}px Figtree, system-ui, sans-serif`;
    /* a road's line is often many short pieces (village streets from ODOT: 30–60 m each), so nearly-straight runs of pieces count as one
       straight stretch (user, 2026-12-04: street names were missing around a village) */
    const runs = p => { const out = []; let i = 0;
      while(i < p.length - 1){ let j = i + 1; const a0 = Math.atan2(p[j][1]-p[i][1], p[j][0]-p[i][0]);
        while(j < p.length - 1){ const a1 = Math.atan2(p[j+1][1]-p[i][1], p[j+1][0]-p[i][0]), a2 = Math.atan2(p[j+1][1]-p[j][1], p[j+1][0]-p[j][0]);
          const d = (x, y) => Math.abs(((x - y + 3*Math.PI) % (2*Math.PI)) - Math.PI);
          if(d(a1, a0) > 0.17 || d(a2, a0) > 0.35) break; j++; }
        out.push([p[i], p[j]]); i = j; }
      return out; };
    for(const f of store.roads.values()){ if(!f.name || !vis(f.bb, e)) continue;
      let c = byName.get(f.name); if(!c){ const w = ctx.measureText(f.name).width; c = {tw: w + 18, tw2: w*12/RS + 10, list: []}; byName.set(f.name, c); }
      for(const p of f.paths) for(const [P0, P1] of runs(p)){
        const ax = (P0[0]-e[0])/r, ay = (e[3]-P0[1])/r, bx = (P1[0]-e[0])/r, by = (e[3]-P1[1])/r, l = Math.hypot(bx-ax, by-ay);
        if(l < c.tw2) continue;   // the name has to fit along a (nearly) straight stretch — a smaller size on short village blocks
        const small = l < c.tw, tw = small ? c.tw2 : c.tw;
        const h = tw/2/l, t0 = Math.max(h, Math.min(1 - h, ((cx-ax)*(bx-ax) + (cy-ay)*(by-ay))/(l*l)));
        const mx = ax + (bx-ax)*t0, my = ay + (by-ay)*t0;
        if(mx < tw/2 || mx > W - tw/2 || my < 10 || my > H - 10) continue;
        c.list.push({d: Math.hypot(mx-cx, my-cy) + (small ? 1e5 : 0), mx, my, small, ang: readable(Math.atan2(by-ay, bx-ax))}); } }   // full size first
    for(const [name, c] of byName){ c.list.sort((a, b) => a.d - b.d);
      for(const k of c.list.slice(0, 40)) if(label(name, k.mx, k.my, {...L, size: k.small ? 12 : RS, bold: true, angle: k.ang, color: aer ? "#fff7d6" : "#7c2d12"})) break; }
  }
  const cvl = !EXP ? mapCoverLeft() : 0, cvr = !EXP ? mapCoverRight() : 0, ve = cvl > 0 || cvr > 0 ? [e[0] + cvl*r, e[1], e[2] - cvr*r, e[3]] : e;   // the part of the map not under the side panel
  if(on("L_soils") && on("T_soils") && view.z >= LMIN.soils) for(const s of store.soils.values()){   // the symbols can be turned off: Layers → Labels (user)
    s.vlab = null; if(!s.sym || !vis(s.bb, e) || (s.bb[2]-s.bb[0])/r < 26) continue;
    const p = viewLabelPoint(s, ve, r); if(!p) continue;
    if(label(s.sym, (p[0]-e[0])/r, (e[3]-p[1])/r, {...L, size: 12.5, bold: true, color: aer ? "#ffe14d" : "#7c2d12"}) !== false) s.vlab = p; }
  else for(const s of store.soils.values()) s.vlab = null;
  if(on("T_contours") && CL.length) contourLadder(CL, e, r, {...L, size: 11, color: aer ? "#ffd9a8" : "#7a4a14"});
  if(anyParcelLabel && !$("T_selonly").checked && on("L_parcels") && view.z >= LMIN.parcelLabels){
    for(const f of store.parcels.values()){ if(selected.has(f.id) || !vis(f.bb, e)) continue;
      if((f.bb[2]-f.bb[0])/r < 50) continue;
      f.a._owner = owners[ownerKey(f.a)] || "";
      label(parcelLines(f.a, twpOf(f)), (f.c[0]-e[0])/r, (e[3]-f.c[1])/r, {...L, size: 11.5}); }
  }
  if(!EXP){   // keep the finished map picture for the fast path
    if(!baseC) baseC = document.createElement("canvas");
    if(baseC.width !== cv.width || baseC.height !== cv.height){ baseC.width = cv.width; baseC.height = cv.height; }
    const bg = baseC.getContext("2d"); bg.setTransform(1, 0, 0, 1, 0, 0); bg.clearRect(0, 0, baseC.width, baseC.height); bg.drawImage(cv, 0, 0);
    baseOK = true; baseKey = key; basePlaced = placed.slice(); baseView = {cx: view.cx, cy: view.cy, z: view.z, W, H, DPR}; lastFull = performance.now(); }
  drawItems(e, r);
  if(!EXP) drawScale(r, aer);
}
/* zoomed out (user): when the job's parcels get too small to see, a pink pin with the job's name marks them, so a phone's location dot can find the site */
function jobPins(e, r){ const groups = [];
  for(const f of selected.values()){ const w = (f.bb[2] - f.bb[0])/r, h = (f.bb[3] - f.bb[1])/r; if(Math.max(w, h) >= 26) return; groups.push(f.c); }
  if(!groups.length) return; const c = [groups.reduce((a, p) => a + p[0], 0)/groups.length, groups.reduce((a, p) => a + p[1], 0)/groups.length];
  const x = (c[0] - e[0])/r, y = (e[3] - c[1])/r; if(x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
  ctx.save(); ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 4, y - 9, x - 11, y - 13, x - 11, y - 21); ctx.arc(x, y - 21, 11, Math.PI, 0); ctx.bezierCurveTo(x + 11, y - 13, x + 4, y - 9, x, y); ctx.closePath();
  ctx.fillStyle = SUBJECT; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y - 21, 4, 0, Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill();
  const t = typeof jobName === "function" ? jobName(meta) : ""; if(t){ ctx.font = "800 12.5px Figtree, system-ui, sans-serif"; ctx.textBaseline = "middle"; const w = ctx.measureText(t).width;
    ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fillRect(x + 14, y - 30, w + 12, 20); ctx.strokeStyle = SUBJECT; ctx.lineWidth = 1.5; ctx.strokeRect(x + 14, y - 30, w + 12, 20); ctx.fillStyle = "#2f2419"; ctx.fillText(t, x + 20, y - 20); }
  ctx.restore(); }
function drawScale(r, aer){
  if(!EXP && typeof soilHere === "function") soilHere();   // Evaluate: the soil you're standing in
  if(!EXP && meas) drawMeas(ext(), r);
  if(!EXP && typeof drawSumLabels === "function") drawSumLabels(ext(), r);   // test hole summaries (office.js), screen only
  const lat = toLL(view.cx, view.cy)[1], ftPerPx = r*Math.cos(lat*Math.PI/180)/US_FT, target = ftPerPx*110;
  const mi = target > 2640, unit = mi ? 5280 : 1, v = target/unit, p = 10**Math.floor(Math.log10(v)), nice = [1, 2, 5, 10].map(m => m*p).filter(m => m <= v).pop() || p;
  const eb = document.getElementById("evalBar"), ebr = eb && !eb.hidden ? eb.getBoundingClientRect() : null;   // phones: lift it above the Evaluate buttons in the corner
  const px = nice*unit/ftPerPx, x = 12, y = H - 16 - (ebr && ebr.height && ebr.left < 60 && ebr.bottom > H - 70 ? H - ebr.top + 4 : 0);
  ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = aer ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.9)";
  ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 6); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = aer ? "#fff" : "#111"; ctx.stroke();
  label(`${nice.toLocaleString()} ${mi ? (nice === 1 ? "mile" : "miles") : "ft"}`, x + px/2, y - 13, {size: 12, bold: true, force: true, color: aer ? "#fff" : "#111", halo: aer ? "rgba(0,0,0,.7)" : "rgba(255,255,255,.9)"});
}
