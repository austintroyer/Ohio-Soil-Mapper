const PARCELS = "https://services2.arcgis.com/MlJ0G8iWUyC7jAmu/arcgis/rest/services/OhioStatewidePacels_full_view/FeatureServer/0/query";
const ROADS = ["https://tims.dot.state.oh.us/ags/rest/services/Roadway_Information/Road_Inventory/MapServer/0/query",
               "https://services6.arcgis.com/tuxY7TQIaDhLWARO/ArcGIS/rest/services/Road_Inventory/FeatureServer/0/query"];
const FIELDS = ["OBJECTID","County","LocalParcelID","StateParcelID","SitusAddressAll","MailAddressAll","CAMADataSite","StateLUC","LandArea"];
const AERIALS = {
  osip3:   {label:"OSIP III leaf-off, 2017–24 (fast)", url:"https://maps.ohio.gov/image/rest/services/osip_3_cache/MapServer/export", kind:"map"},
  current: {label:"OSIP most current, full resolution (slower)", url:"https://maps.ohio.gov/image/rest/services/osip_most_current/ImageServer/exportImage", kind:"image"}};
const AERIAL_MAX = 4096;
function aerialGrid(box, px, maxPx){
  const sx = box[2]-box[0], sy = box[3]-box[1];
  px = Math.max(px, Math.max(sx, sy)/maxPx);
  const w = Math.ceil(sx/px), h = Math.ceil(sy/px);
  return {w, h, px, bb: [box[0], box[3] - h*px, box[0] + w*px, box[3]]};
}
async function fetchAerial(box, wkid, key, px, maxPx = AERIAL_MAX, signal){
  const src = AERIALS[key], g = aerialGrid(box, px, maxPx);
  const p = {bbox: g.bb.join(","), bboxSR: wkid, imageSR: wkid, size: `${g.w},${g.h}`, format:"jpg", f:"image"};
  if(src.kind === "map") Object.assign(p, {transparent:"false", dpi:"96"}); else Object.assign(p, {compressionQuality:"85", interpolation:"RSP_BilinearInterpolation"});
  const r = await fetch(src.url, {method:"POST", body: new URLSearchParams(p), signal});
  if(!r.ok) throw new Error("Aerial service answered " + r.status);
  const blob = await r.blob();
  if(/json|text/.test(blob.type)){ let m = "error"; try { const j = JSON.parse(await blob.text()); m = (j.error && j.error.message) || m; } catch(e){} throw new Error("Aerial service: " + m); }
  return {...g, blob};
}
const worldFile = g => [g.px, 0, 0, -g.px, g.bb[0] + g.px/2, g.bb[3] - g.px/2].map(v => Number(v).toFixed(6)).join("\r\n") + "\r\n";
function parseLatLon(text){
  const t = text.trim().toUpperCase(), nums = (t.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  let a, b;
  if(nums.length === 2){ [a, b] = nums; }
  else if(nums.length === 4){ a = Math.sign(nums[0]||1)*(Math.abs(nums[0]) + nums[1]/60); b = Math.sign(nums[2]||1)*(Math.abs(nums[2]) + nums[3]/60); }
  else if(nums.length === 6){ a = Math.sign(nums[0]||1)*(Math.abs(nums[0]) + nums[1]/60 + nums[2]/3600); b = Math.sign(nums[3]||1)*(Math.abs(nums[3]) + nums[4]/60 + nums[5]/3600); }
  else throw new Error("Enter latitude and longitude, e.g. 40.5518, -81.7196");
  if(Math.abs(a) > 60 && Math.abs(b) < 60) [a, b] = [b, a];      // longitude typed first
  let lat = Math.abs(a), lon = -Math.abs(b);                        // Ohio: north latitude, west longitude
  if(lat < 38 || lat > 42.4 || lon < -85 || lon > -80.3) throw new Error(`${lat.toFixed(5)}, ${lon.toFixed(5)} isn't in Ohio — check the numbers.`);
  return {lat, lon};
}
async function searchPoint(lat, lon, signal){
  const base = {geometry: `${lon},${lat}`, geometryType:"esriGeometryPoint", inSR: 4326, spatialRel:"esriSpatialRelIntersects",
    outFields: FIELDS.join(","), returnGeometry:"false"};
  let j = await post(PARCELS, base, signal), near = false;
  if(!(j.features||[]).length){ j = await post(PARCELS, {...base, distance: 150, units:"esriSRUnit_Foot"}, signal); near = true; }
  return {rows: (j.features||[]).map(f => f.attributes), near};
}
const TWP = "https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_Township_Boundaries/FeatureServer/0/query";
const MAX = 200;
const COUNTIES = ["Adams","Allen","Ashland","Ashtabula","Athens","Auglaize","Belmont","Brown","Butler","Carroll","Champaign","Clark","Clermont","Clinton","Columbiana","Coshocton","Crawford","Cuyahoga","Darke","Defiance","Delaware","Erie","Fairfield","Fayette","Franklin","Fulton","Gallia","Geauga","Greene","Guernsey","Hamilton","Hancock","Hardin","Harrison","Henry","Highland","Hocking","Holmes","Huron","Jackson","Jefferson","Knox","Lake","Lawrence","Licking","Logan","Lorain","Lucas","Madison","Mahoning","Marion","Medina","Meigs","Mercer","Miami","Monroe","Montgomery","Morgan","Morrow","Muskingum","Noble","Ottawa","Paulding","Perry","Pickaway","Pike","Portage","Preble","Putnam","Richland","Ross","Sandusky","Scioto","Seneca","Shelby","Stark","Summit","Trumbull","Tuscarawas","Union","Van Wert","Vinton","Warren","Washington","Wayne","Williams","Wood","Wyandot"];
const NORTH = new Set(["Allen","Ashland","Ashtabula","Auglaize","Carroll","Columbiana","Crawford","Cuyahoga","Defiance","Delaware","Erie","Fulton","Geauga","Hancock","Hardin","Harrison","Henry","Holmes","Huron","Jefferson","Knox","Lake","Logan","Lorain","Lucas","Mahoning","Marion","Medina","Mercer","Morrow","Ottawa","Paulding","Portage","Putnam","Richland","Sandusky","Seneca","Shelby","Stark","Summit","Trumbull","Tuscarawas","Union","Van Wert","Wayne","Williams","Wood","Wyandot"]);
const lcc = (n,p1,p2,lat0) => `PROJCS["NAD_1983_StatePlane_Ohio_${n}_Feet",GEOGCS["GCS_North_American_1983",DATUM["D_North_American_1983",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",1968500.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",-82.5],PARAMETER["Standard_Parallel_1",${p1}],PARAMETER["Standard_Parallel_2",${p2}],PARAMETER["Latitude_Of_Origin",${lat0}],UNIT["Foot_US",0.3048006096012192]]`;
const PRJ = {3734: lcc("North_FIPS_3401","40.43333333333333","41.7","39.66666666666666"),
             3735: lcc("South_FIPS_3402","38.73333333333333","40.03333333333333","38.0")};
const clean = s => String(s||"").replace(/\s+/g," ").trim();
const titleCase = s => String(s||"").toLowerCase().replace(/\b\w/g, m => m.toUpperCase());
const zoneFor = c => NORTH.has(titleCase(c).trim()) ? 3734 : 3735;

/* on-device cache (IndexedDB): roads, parcels, outlines and elevation you've already loaded come back instantly next time */
const IDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise(res => { try { const r = indexedDB.open("osm-cache", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("t");
      r.onsuccess = () => { res(r.result); setTimeout(() => IDB.prune(), 8000); }; r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch(e){ res(null); } }));
  return {
    async get(k, maxAge){ const db = await open(); if(!db) return null;
      return new Promise(res => { try { const q = db.transaction("t").objectStore("t").get(k);
        q.onsuccess = () => { const v = q.result; res(v && Date.now() - v.at < maxAge ? v.d : null); }; q.onerror = () => res(null);
      } catch(e){ res(null); } }); },
    async put(k, d){ const db = await open(); if(!db) return; return new Promise(res => { try { const t = db.transaction("t", "readwrite"); t.objectStore("t").put({at: Date.now(), d}, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); } catch(e){ res(false); } }); },
    async del(k){ const db = await open(); if(!db) return; try { db.transaction("t", "readwrite").objectStore("t").delete(k); } catch(e){} },
    async prune(){ const db = await open(); if(!db) return;   // drop anything older than 60 days
      try { const cur = db.transaction("t", "readwrite").objectStore("t").openCursor();
        cur.onsuccess = () => { const r = cur.result; if(!r) return; if(!/^(rmap|rpt):/.test(String(r.key)) && Date.now() - r.value.at > 60*864e5) r.delete(); r.continue(); }; } catch(e){} }
  };
})();
const slim = fs => fs.map(f => ({attributes: f.attributes, geometry: f.geometry}));
async function cached(key, maxAgeDays, fetcher){   // fetcher returns {data, keep}; keep=false means "don't save this one"
  const hit = await IDB.get(key, maxAgeDays*864e5); if(hit) return hit;
  let got; try { got = await fetcher(); }
  catch(e){ const old = await IDB.get(key, Infinity); if(old) return old; throw e; }   // no signal on site: an older copy beats nothing (Save for offline)
  const {data, keep = true} = got; if(keep) IDB.put(key, data); return data;
}
async function post(url, params, signal, timeoutMs = 30000){
  // every request gives up after 30 s so a hung server can't block the download queue
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeoutMs);
  if(signal){ if(signal.aborted) ac.abort(); else signal.addEventListener("abort", () => ac.abort(), {once: true}); }
  let r;
  try { r = await fetch(url, {method:"POST", body: new URLSearchParams({...params, f:"json"}), signal: ac.signal}); }
  catch(e){ clearTimeout(t); if(ac.signal.aborted && !(signal && signal.aborted)) throw new Error("timed out"); throw e; }
  clearTimeout(t);
  if(!r.ok) throw new Error("Server answered " + r.status);
  const j = await r.json();
  if(j.error) throw new Error((j.error.message||"Server error") + " " + (j.error.details||[]).join("; "));
  return j;
}
const sq = s => s.replace(/'/g,"''");
/* fast = index-friendly (exact / starts-with, no functions on fields); slow = match anywhere */
function buildWhere(text, mode, county, fast){
  text = text.trim().toUpperCase();
  if(!text) throw new Error("Type a parcel number or address first.");
  const c = [];
  if(mode === "parcel"){
    const raw = sq(text.replace(/\s+/g, ""));
    if(fast) c.push(`(LocalParcelID = '${raw}' OR LocalParcelID LIKE '${raw}%')`);
    else { const pat = text.split(/[^A-Z0-9]+/).filter(Boolean).map(sq).join("%");
      c.push(`(UPPER(LocalParcelID) LIKE '%${pat}%' OR UPPER(StateParcelID) LIKE '%${pat}%')`); }
  } else {
    const words = text.split(/[\s,]+/).filter(Boolean);
    if(fast){ if(!/^\d+[A-Z]?$/.test(words[0]) || words.length < 2) return null;   // fast path needs "number street"
      c.push(`SitusAddressAll LIKE '${sq(words[0])} %'`); words.shift(); }
    for(const w of words) c.push(`UPPER(SitusAddressAll) LIKE '%${sq(w)}%'`);
  }
  if(county) c.push(`County = '${sq(county)}'`);
  return c.join(" AND ");
}
async function search(text, mode, county, signal){
  const run = async where => { const j = await post(PARCELS, {where, outFields: FIELDS.join(","), returnGeometry:"false", resultRecordCount: MAX}, signal);
    return {rows: (j.features||[]).map(f => f.attributes), more: !!j.exceededTransferLimit}; };
  const fastWhere = buildWhere(text, mode, county, true);
  let res = fastWhere ? await run(fastWhere) : {rows: []};
  if(!res.rows.length) res = await run(buildWhere(text, mode, county, false));
  const k = a => (a.County||"") + "|" + (a.LocalParcelID||"");
  res.rows.sort((a, b) => k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0);
  return res;
}
/* ---- statewide search (user: address or owner name anywhere in Ohio) ----
   Addresses: Ohio's 911 address points (LBRS, maps.ohio.gov) — a statewide query takes ~3 s, the parcel layer's own address field can't be searched statewide (times out).
   Owners: ODNR's statewide parcels (OWNER1/OWNER2, PIN, COUNTY; county copies from 2023, Franklin 2024; no owners for Summit). Name prefix queries are fast (~0.2 s),
   "contains" queries take ~3–9 s, so both name orders are tried as prefixes first. PINs match the statewide parcel layer's LocalParcelID, so a result maps to its parcel. */
const ODNR_PARCELS = "https://gis.ohiodnr.gov/arcgis/rest/services/OIT_Services/odnr_landbase_v2/MapServer/4/query";
const ADDR_PTS = "https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_Statewide_LBRS_Address_Points/FeatureServer/0/query";
const ODNR_F = "OBJECTID,OWNER1,OWNER2,PIN,COUNTY,ASSR_ACRES,CurrentTo";
const DIRS = new Set(["N","S","E","W","NE","NW","SE","SW","NORTH","SOUTH","EAST","WEST"]);
const STYPES = new Set(["RD","ROAD","ST","STREET","AVE","AV","AVENUE","DR","DRIVE","LN","LANE","CT","COURT","BLVD","BOULEVARD","PIKE","PK","HWY","HIGHWAY","CIR","CIRCLE","PL","PLACE","TRL","TRAIL","WAY","PKWY","TER","TERRACE","RUN","OH","OHIO"]);
async function addressSearch(text, signal){   // "817 Sylvan Shores Dr South Vienna" → address points [{lat, lon, label, sub}]
  const w = text.toUpperCase().replace(/[.,#]/g, " ").split(/\s+/).filter(Boolean), m = (w[0] || "").match(/^(\d+)([A-Z]?)$/);
  if(!m || w.length < 2) return null;
  const rest = w.slice(1), routeNo = rest.find(x => /^\d+[A-Z]?$/.test(x) && !/^\d{5}$/.test(x)), word = rest.find(x => /^[A-Z]{2,}/.test(x) && !DIRS.has(x) && !STYPES.has(x) && !/^(SR|CR|TR|US|TWP|COUNTY|STATE|TOWNSHIP|ROUTE)$/.test(x));
  const c = [`addr_num = ${Number(m[1])}`]; if(routeNo) c.push(`str_name LIKE '%${sq(routeNo)}%'`); else if(word) c.push(`UPPER(str_name) LIKE '${sq(word)}%'`); else return null;
  const j = await post(ADDR_PTS, {where: c.join(" AND "), outFields: "addr_num,addnum_suf,str_pre,str_name,str_type,str_suffix,unit_num,usps_city,zip", returnGeometry: "true", outSR: 4326, resultRecordCount: 100}, signal);
  const out = (j.features || []).filter(f => f.geometry).map(f => { const a = f.attributes;
    const v = k => clean(a[k]), label = addrCase([v("addr_num") + v("addnum_suf"), v("str_pre"), v("str_name"), v("str_type"), v("str_suffix"), v("unit_num") ? "#" + v("unit_num") : ""].filter(Boolean).join(" "));
    const sub = [addrCase(v("usps_city")), v("zip")].filter(Boolean).join(" ");
    const hay = (label + " " + sub).toUpperCase(), score = rest.filter(x => hay.includes(x)).length;
    return {lat: f.geometry.y, lon: f.geometry.x, label, sub, score}; });
  out.sort((a, b) => b.score - a.score || (a.label + a.sub < b.label + b.sub ? -1 : 1));
  const top = out.length ? out[0].score : 0; return out.filter(r => r.score >= Math.min(top, rest.length - 1)); }
async function ownerSearch(text, county, signal){   // "Steven Troyer" or "Troyer Steven" → owner rows
  const w = text.toUpperCase().replace(/[^A-Z0-9&'\- ]/g, " ").split(/\s+/).filter(Boolean); if(!w.length) return [];
  const cty = county ? ` AND COUNTY = '${sq(county)}'` : "", q = where => post(ODNR_PARCELS, {where: where + cty, outFields: ODNR_F, returnGeometry: "false", resultRecordCount: 150}, signal).then(j => j.features || [], () => []);
  const orders = [...new Set([w.join(" "), w.length > 1 ? [w[w.length - 1], ...w.slice(0, -1)].join(" ") : ""].filter(Boolean))];
  let fs = (await Promise.all(orders.flatMap(o => [q(`OWNER1 LIKE '${sq(o)}%'`), q(`OWNER2 LIKE '${sq(o)}%'`)]))).flat();
  if(!fs.length && w.length > 1){   // slower: last name first, other words anywhere ("Troyer" … "Steven")
    const others = (a, b) => b.map(x => `OWNER1 LIKE '%${sq(x)}%'`).join(" AND ");
    fs = (await Promise.all([q(`OWNER1 LIKE '${sq(w[w.length - 1])}%' AND ` + others(0, w.slice(0, -1))), q(`OWNER1 LIKE '${sq(w[0])}%' AND ` + others(0, w.slice(1)))])).flat(); }
  const seen = new Set(), rows = [];
  for(const f of fs){ const a = f.attributes, k = a.COUNTY + "|" + a.PIN; if(seen.has(k)) continue; seen.add(k); rows.push(a); }
  rows.sort((a, b) => (a.OWNER1 || "") < (b.OWNER1 || "") ? -1 : (a.OWNER1 || "") > (b.OWNER1 || "") ? 1 : (a.COUNTY + a.PIN < b.COUNTY + b.PIN ? -1 : 1));
  return rows; }
async function pinSearch(text, signal){   // a parcel # with no county: every county's parcels that start with it
  const raw = sq(text.trim().toUpperCase().replace(/\s+/g, ""));
  const j = await post(ODNR_PARCELS, {where: `PIN = '${raw}' OR PIN LIKE '${raw}%'`, outFields: ODNR_F, returnGeometry: "false", resultRecordCount: 150}, signal);
  return (j.features || []).map(f => f.attributes); }
/* the owner of one parcel (ODNR, county copies from 2023): "TROYER STEVEN J" → "Steven J Troyer"; companies, trusts etc. kept as written */
/* ODNR writes counties as "Wayne", OGRIP as "WAYNE" — ask for both spellings (a live check, 2026-12-03, found 'WAYNE' matched nothing) */
const odnrCounty = c => { const u = String(c || "").toUpperCase(), t = titleCase(String(c || "")); return `COUNTY IN ('${sq(u)}','${sq(t)}')`; };
async function ownerOf(county, pin){ if(!county || !pin) return "";
  try { const j = await post(ODNR_PARCELS, {where: `${odnrCounty(county)} AND PIN = '${sq(String(pin))}'`, outFields: "OWNER1,OWNER2", returnGeometry: "false", resultRecordCount: 1});
    const a = ((j.features || [])[0] || {}).attributes; return a && a.OWNER1 ? ownerName(a.OWNER1) : ""; } catch(e){ return ""; } }
function ownerName(raw){ const s = clean(raw).toUpperCase(); if(!s) return "";
  if(/\b(LLC|L L C|INC|CORP|CO|COMPANY|LTD|TRUST|TRUSTEE|TRS|ESTATE|CHURCH|TOWNSHIP|TWP|CITY|COUNTY|VILLAGE|STATE|BOARD|ASSOC|ASSN|BANK|FARMS?|PARTNERS|LP|DISTRICT|SCHOOL|CLUB|HOMES|PROPERTIES|ENTERPRISES|HOLDINGS|OF)\b/.test(s)) return titleCase(s).replace(/\b(Llc|Inc|Lp|Ltd)\b/g, w => w === "Inc" || w === "Ltd" ? w : w.toUpperCase());
  const parts = s.split(/\s*&\s*|\s+AND\s+/), first = parts[0].split(/\s+/);
  if(first.length < 2 || first.length > 4) return titleCase(s);
  const last = first[0], given = [first.slice(1).join(" "), ...parts.slice(1).map(p => p.split(/\s+/).filter(w => w !== last).join(" "))].filter(Boolean);
  return titleCase(given.join(" & ") + " " + last); }
/* a parcel's owner mailing address ("123  MAIN ST  WOOSTER OH 44691"): only when it reads like a real address — the field is empty or junk in many counties */
function mailParts(raw){
  const segs = String(raw || "").trim().split(/\s{2,}/).map(clean).filter(Boolean); if(!segs.length) return null;
  const withSt = /^([A-Za-z][A-Za-z .'-]*?)[\s,]+([A-Za-z]{2})[\s,]+(\d{5})(?:-?\d{4})?$/, noSt = /^([A-Za-z][A-Za-z .'-]*?)[\s,]+(\d{5})(?:-?\d{4})?$/;
  for(const re of [withSt, noSt]) for(let i = segs.length - 1; i >= 1; i--){ const m = segs.slice(i).join(" ").match(re);   // city + state + ZIP first, then city + ZIP
    if(!m || (re === noSt && /^[A-Za-z]{2}$/.test(m[1]))) continue; const street = segs.slice(0, i).join(" "), st = re === withSt ? m[2].toUpperCase() : "", zip = re === withSt ? m[3] : m[2];
    if(!/\d/.test(street) && !/\bP\.?\s?O\.?\s*BOX\b/i.test(street)) return null;
    return {street: addrCase(street), line2: `${addrCase(m[1])}, ${st ? st + " " : ""}${zip}`}; }
  return null; }
async function ownerParcels(rows, signal){   // ODNR rows → the statewide parcel layer's records (for the address and to pick it), by county + parcel #
  const by = new Map(); for(const r of rows.slice(0, 80)) (by.get(r.COUNTY) || by.set(r.COUNTY, []).get(r.COUNTY)).push(r.PIN);
  const got = new Map();
  await Promise.all([...by].map(async ([c, pins]) => { try {
    const j = await post(PARCELS, {where: `County = '${sq(c)}' AND LocalParcelID IN (${pins.map(p => `'${sq(String(p))}'`).join(",")})`, outFields: FIELDS.join(","), returnGeometry: "false"}, signal);
    for(const f of j.features || []) got.set(f.attributes.County + "|" + f.attributes.LocalParcelID, f.attributes); } catch(e){ if(e.name === "AbortError") throw e; } }));
  return got; }
const polys = j => (j.features||[]).filter(f => f.geometry && f.geometry.rings && f.geometry.rings.length)
  .map(f => ({attributes: f.attributes, rings: f.geometry.rings.map(r => r.map(p => [p[0], p[1]]))}));
async function fetchParcels(ids, wkid){
  return polys(await post(PARCELS, {objectIds: ids.join(","), outFields: FIELDS.join(","), returnGeometry:"true", outSR: wkid}));
}
const envParams = (box, wkid) => ({geometry: JSON.stringify({xmin:box[0],ymin:box[1],xmax:box[2],ymax:box[3],spatialReference:{wkid}}),
  geometryType:"esriGeometryEnvelope", inSR: wkid, spatialRel:"esriSpatialRelIntersects", outSR: wkid, returnGeometry:"true"});
async function fetchNeighbors(box, wkid, skipIds){
  const skip = new Set(skipIds);
  const j = await post(PARCELS, {...envParams(box, wkid), where:"1=1", outFields: FIELDS.join(","), resultRecordCount: 2000});
  return polys(j).filter(f => !skip.has(f.attributes.OBJECTID));
}
async function fetchRoads(box, wkid){
  let lastErr, src = 0;
  for(const url of ROADS){
    try {
      const j = await post(url, {...envParams(box, wkid), where:"1=1", outFields:"*"});
      const roads = (j.features||[]).filter(f => f.geometry && f.geometry.paths).map(f => {
        const a = f.attributes, name = a.STREET_NAME ?? a.STREET_NAM ?? "", suf = a.STREET_SUFFIX_CD ?? a.STREET_SUF ?? "";
        return {name: [name, suf].map(s => String(s||"").trim()).filter(Boolean).join(" "),
                route: String(a.ROUTE_TYPE||"").trim(), juris: String(a.JURISDICTION_CD ?? a.JURISDICTI ?? "").trim(),
                paths: f.geometry.paths.map(p => p.map(q => [q[0], q[1]]))};
      });
      return {roads, limited: src > 0};
    } catch(e){ lastErr = e; src++; }
  }
  throw new Error("Road centerlines unavailable: " + (lastErr && lastErr.message));
}

async function fetchTownships(parcels, wkid){
  const out = {};
  await Promise.all(parcels.map(async f => {
    let big = f.rings[0]; for(const r of f.rings) if(Math.abs(ringArea(r)) > Math.abs(ringArea(big))) big = r;
    const [x, y] = centroid(big);
    try { const j = await post(TWP, {geometry: `${x},${y}`, geometryType:"esriGeometryPoint", inSR: wkid, spatialRel:"esriSpatialRelIntersects",
      outFields:"twp_name", returnGeometry:"false"});
      out[f.attributes.OBJECTID] = ((j.features||[])[0] || {attributes:{}}).attributes.twp_name || ""; } catch(e){ out[f.attributes.OBJECTID] = null; }
  }));
  return out;
}
function infoLines(a){
  const t = a._twp ? (/township$/i.test(a._twp) ? a._twp : a._twp + " Township") : "";
  return [a._owner, clean(a.SitusAddressAll), [a.County ? titleCase(a.County) + " County" : "", t].filter(Boolean).join(", "),
          a.LocalParcelID ? "Parcel " + a.LocalParcelID : ""].map(s => String(s||"").trim()).filter(Boolean);
}
function ringArea(r){ let a=0; for(let i=0;i<r.length-1;i++) a += r[i][0]*r[i+1][1] - r[i+1][0]*r[i][1]; return a/2; }
function bbox(lines){ let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const r of lines) for(const [x,y] of r){ if(x<x0)x0=x; if(y<y0)y0=y; if(x>x1)x1=x; if(y>y1)y1=y; }
  return [x0,y0,x1,y1]; }
const grow = (b,m) => [b[0]-m,b[1]-m,b[2]+m,b[3]+m];
function centroid(r){ let a=0,cx=0,cy=0;
  for(let i=0;i<r.length-1;i++){ const c=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1]; a+=c; cx+=(r[i][0]+r[i+1][0])*c; cy+=(r[i][1]+r[i+1][1])*c; }
  if(Math.abs(a)<1e-12){ let sx=0,sy=0; for(const p of r){sx+=p[0];sy+=p[1];} return [sx/r.length, sy/r.length]; }
  return [cx/(3*a), cy/(3*a)]; }
function dedupe(pts){ const o=[]; for(const p of pts) if(!o.length || Math.hypot(p[0]-o[o.length-1][0], p[1]-o[o.length-1][1]) > 1e-6) o.push(p); return o; }
/* parallel offset of an open polyline, mitred joins (miter capped) */
function offsetLine(pts, d){
  pts = dedupe(pts); if(pts.length < 2) return null;
  const N = [];
  for(let i=0;i<pts.length-1;i++){ const dx=pts[i+1][0]-pts[i][0], dy=pts[i+1][1]-pts[i][1], L=Math.hypot(dx,dy); N.push([-dy/L, dx/L]); }
  return pts.map((p,i) => {
    let n, k = 1;
    if(i === 0) n = N[0]; else if(i === pts.length-1) n = N[N.length-1];
    else { const a=N[i-1], b=N[i]; let mx=a[0]+b[0], my=a[1]+b[1]; const ml=Math.hypot(mx,my);
      if(ml < 1e-9){ n = a; } else { n = [mx/ml, my/ml]; k = 1/Math.max(n[0]*a[0]+n[1]*a[1], 0.35); } }
    return [p[0] + n[0]*d*k, p[1] + n[1]*d*k];
  });
}
/* clip a polyline to a box (Liang–Barsky per segment), returns pieces */
function clipLine(pts, b){
  const out = []; let cur = null;
  for(let i=0;i<pts.length-1;i++){
    const [x,y]=pts[i], dx=pts[i+1][0]-x, dy=pts[i+1][1]-y, P=[-dx,dx,-dy,dy], Q=[x-b[0],b[2]-x,y-b[1],b[3]-y];
    let u0=0, u1=1, vis=true;
    for(let k=0;k<4;k++){ if(P[k]===0){ if(Q[k]<0){vis=false;break;} } else { const t=Q[k]/P[k];
      if(P[k]<0){ if(t>u1){vis=false;break;} if(t>u0)u0=t; } else { if(t<u0){vis=false;break;} if(t<u1)u1=t; } } }
    if(!vis){ if(cur){ out.push(cur); cur=null; } continue; }
    const A=[x+u0*dx, y+u0*dy], B=[x+u1*dx, y+u1*dy];
    if(!cur || u0>0){ if(cur) out.push(cur); cur=[A]; }
    cur.push(B);
    if(u1<1){ out.push(cur); cur=null; }
  }
  if(cur) out.push(cur);
  return out.filter(p => p.length >= 2);
}
/* turn raw fetched data into drawable/exportable layers */
function buildLayers(parcels, ctx, opt){
  const box = grow(bbox(parcels.flatMap(f => f.rings)), opt.margin);
  const L = {box, parcels, adj: opt.adj ? (ctx.adj||[]) : [], roads: [], row: [], contours: []};
  if(opt.cont) L.contours = (ctx.contours||[]).map(c => { const q = c.elev/(opt.cint*5); return {...c, major: Math.abs(q - Math.round(q)) < 1e-6}; });
  for(const r of (opt.road || opt.row) ? (ctx.roads||[]) : []){
    for(const p of r.paths){
      if(opt.road) for(const piece of clipLine(p, box)) L.roads.push({name:r.name, route:r.route, juris:r.juris, pts:piece});
      if(opt.row) for(const side of [1,-1]){ const o = offsetLine(p, side*opt.rowW/2); if(o) for(const piece of clipLine(o, box))
        L.row.push({name:r.name, side: side>0 ? "L" : "R", width:opt.rowW, pts:piece}); }
    }
  }
  return L;
}

/* ---------- elevation (USGS 3DEP lidar DEM) and contours ---------- */
const DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";
const US_FT = 0.3048006096012192;
function lzw(src){
  const total = src.length*8, out = []; let pos = 0, len = 9, dict, prev = null;
  const read = () => { if(pos+len > total) return 257; let v = 0;
    for(let i=0;i<len;i++){ const p = pos+i; v = (v<<1) | ((src[p>>3] >> (7-(p&7))) & 1); } pos += len; return v; };
  const reset = () => { dict = []; for(let i=0;i<256;i++) dict[i] = [i]; dict[256] = dict[257] = null; len = 9; };
  reset();
  for(;;){ const code = read(); if(code === 257) break;
    if(code === 256){ reset(); prev = null; continue; }
    let entry;
    if(prev === null) entry = dict[code];
    else if(code < dict.length && dict[code]){ entry = dict[code]; dict.push(prev.concat(entry[0])); }
    else { entry = prev.concat(prev[0]); dict.push(entry); }
    if(!entry) break;
    for(const b of entry) out.push(b);
    prev = entry;
    if(dict.length + 1 >= (1<<len) && len < 12) len++;
  }
  return new Uint8Array(out);
}
const inflate = async raw => new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
async function decodeTiff(buf){
  const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949, u16 = o => dv.getUint16(o,le), u32 = o => dv.getUint32(o,le);
  if(u16(2) !== 42) throw new Error("Elevation service didn't send a readable TIFF.");
  const ifd = u32(4), n = u16(ifd), T = {};
  for(let k=0;k<n;k++){ const e = ifd+2+k*12, tag = u16(e), type = u16(e+2), cnt = u32(e+4), sz = type===3 ? 2 : 4;
    const at = cnt*sz <= 4 ? e+8 : u32(e+8), v = [];
    if(type === 3 || type === 4) for(let i=0;i<cnt;i++) v.push(type===3 ? u16(at+2*i) : u32(at+4*i));
    T[tag] = v; }
  const W = T[256][0], H = T[257][0], bps = (T[258]||[1])[0], comp = (T[259]||[1])[0], fmt = (T[339]||[1])[0], pred = (T[317]||[1])[0];
  if(bps !== 32 || fmt !== 3) throw new Error("Unexpected elevation format (" + bps + "-bit, format " + fmt + ").");
  const tiled = !!T[322], bw = tiled ? T[322][0] : W, bh = tiled ? T[323][0] : ((T[278]||[H])[0]);
  const offs = tiled ? T[324] : T[273], cnts = tiled ? T[325] : T[279], across = tiled ? Math.ceil(W/bw) : 1;
  const out = new Float32Array(W*H).fill(NaN);
  for(let b=0;b<offs.length;b++){
    const raw = new Uint8Array(buf, offs[b], cnts[b]);
    let d = comp === 1 ? raw : comp === 5 ? lzw(raw) : (comp === 8 || comp === 32946) ? await inflate(raw) : null;
    if(!d) throw new Error("Unsupported TIFF compression " + comp + ".");
    const rows = Math.min(bh, Math.floor(d.length / (bw*4)));
    if(pred === 3){ const fixed = new Uint8Array(d.length), rb = bw*4;
      for(let r=0;r<rows;r++){ const row = d.slice(r*rb, r*rb+rb); for(let i=1;i<rb;i++) row[i] = (row[i] + row[i-1]) & 255;
        for(let i=0;i<bw;i++) for(let k=0;k<4;k++) fixed[r*rb + i*4 + k] = row[k*bw + i]; }
      d = fixed; }
    const bd = new DataView(d.buffer, d.byteOffset, d.byteLength), bigE = pred === 3 ? false : le;
    const bx = (b % across)*bw, by = Math.floor(b/across)*bh;
    for(let r=0;r<rows;r++){ const y = by + r; if(y >= H) break;
      for(let c=0;c<bw;c++){ const x = bx + c; if(x >= W) break; out[y*W + x] = bd.getFloat32((r*bw + c)*4, bigE); } }
  }
  return {w: W, h: H, data: out};
}
/* the elevation at a test hole (slope, shape, position on landform): Ohio's own statewide lidar DEM first — OSIP I, 2.5 ft cells, in feet,
   quick — then the USGS 3DEP service, which has been slow and often down (502/504, 20 s answers; checked 2026-12-04). */
const OH_DEM = "https://maps.ohio.gov/image/rest/services/OSIPI_DEM/ImageServer/exportImage";
async function fetchDEM(box, wkid){
  const sx = box[2]-box[0], sy = box[3]-box[1], cell = Math.max(2.5, Math.max(sx, sy)/1600);
  const w = Math.ceil(sx/cell) + 1, h = Math.ceil(sy/cell) + 1, x0 = box[0], y1 = box[3];
  const bb = [x0 - cell/2, y1 - (h-0.5)*cell, x0 + (w-0.5)*cell, y1 + cell/2];
  const ask = async (url, ms) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(url, {method:"POST", signal: ac.signal, body: new URLSearchParams({bbox: bb.join(","), bboxSR: wkid, imageSR: wkid, size: `${w},${h}`,
        format:"tiff", pixelType:"F32", noData:"-9999", compression:"None", interpolation:"RSP_BilinearInterpolation", f:"image"})});
      if(!r.ok) throw new Error("Elevation service answered " + r.status);
      const buf = await r.arrayBuffer();
      if(new Uint8Array(buf, 0, 1)[0] === 123){ const j = JSON.parse(new TextDecoder().decode(buf)); throw new Error("Elevation service: " + ((j.error && j.error.message) || "error")); }
      return await decodeTiff(buf); } finally { clearTimeout(t); } };
  const grid = (t, toFt) => { const z = new Float32Array(t.w*t.h); let ok = 0;
    for(let i=0;i<z.length;i++){ const v = t.data[i]; z[i] = (isFinite(v) && v > 0) ? v*toFt : NaN; if(z[i] === z[i]) ok++; }
    return ok > z.length*0.5 ? {w: t.w, h: t.h, x0, y1, cell, z} : null; };
  try { const g = grid(await ask(OH_DEM, 12000), 1); if(g) return g; } catch(e){}   // Ohio lidar: already in feet
  let last;
  for(let i = 0; i < 2; i++) try { const g = grid(await ask(DEM, 45000), 1/US_FT); if(g) return g; last = new Error("No elevation data here"); }   // USGS: meters -> US ft
    catch(e){ last = e; await new Promise(r => setTimeout(r, 1500)); }
  throw last;
}
function smoothGrid(g, passes){
  let z = g.z; const {w, h} = g;
  for(let p=0;p<passes;p++) for(const horiz of [true, false]){
    const o = new Float32Array(z.length);
    for(let j=0;j<h;j++) for(let i=0;i<w;i++){ const k = j*w+i; if(!isFinite(z[k])){ o[k] = NaN; continue; }
      let s = 2*z[k], wt = 2;
      for(const dd of [-1, 1]){ const ii = horiz ? i+dd : i, jj = horiz ? j : j+dd;
        if(ii>=0 && ii<w && jj>=0 && jj<h){ const v = z[jj*w+ii]; if(isFinite(v)){ s += v; wt++; } } }
      o[k] = s/wt; }
    z = o; }
  return {...g, z};
}
function simplify(pts, tol){
  if(pts.length < 3) return pts;
  const f = pts[0], l = pts[pts.length-1];
  if(f[0] === l[0] && f[1] === l[1]){   // closed loop: split at the farthest vertex
    let m = 1, md = -1; for(let i=1;i<pts.length-1;i++){ const d = Math.hypot(pts[i][0]-f[0], pts[i][1]-f[1]); if(d > md){ md = d; m = i; } }
    if(pts.length < 5) return pts;
    return simplify(pts.slice(0, m+1), tol).concat(simplify(pts.slice(m), tol).slice(1));
  }
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length-1] = 1; const st = [[0, pts.length-1]];
  while(st.length){ const [a, b] = st.pop(); const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx-ax, dy = by-ay, L = Math.hypot(dx, dy) || 1e-12;
    let mi = -1, md = tol;
    for(let i=a+1;i<b;i++){ const d = Math.abs(dy*(pts[i][0]-ax) - dx*(pts[i][1]-ay))/L; if(d > md){ md = d; mi = i; } }
    if(mi > 0){ keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
function contourGrid(g, interval){
  const {w, h, z, x0, y1, cell} = g;
  let mn = Infinity, mx = -Infinity; for(const v of z) if(isFinite(v)){ if(v<mn) mn=v; if(v>mx) mx=v; }
  if(!isFinite(mn)) throw new Error("No elevation data for this area.");
  if((mx-mn)/interval > 600) throw new Error("That interval is too small for this much relief — try a larger one.");
  const levels = new Map();   // level index -> {segs:[], pts: Map}
  const H0 = w*h;
  for(let j=0;j<h-1;j++) for(let i=0;i<w-1;i++){
    const a = z[j*w+i], b = z[j*w+i+1], c = z[(j+1)*w+i+1], d = z[(j+1)*w+i];
    if(!(isFinite(a) && isFinite(b) && isFinite(c) && isFinite(d))) continue;
    const lo = Math.min(a,b,c,d), hi = Math.max(a,b,c,d);
    for(let k = Math.ceil(lo/interval); k*interval <= hi; k++){
      const L = k*interval, A = a>=L, B = b>=L, C = c>=L, D = d>=L, idx = (A?8:0)|(B?4:0)|(C?2:0)|(D?1:0);
      if(idx === 0 || idx === 15) continue;
      let lv = levels.get(k); if(!lv){ lv = {segs: [], pts: new Map()}; levels.set(k, lv); }
      const X = ii => x0 + ii*cell, Y = jj => y1 - jj*cell;
      const pt = (id, p) => { if(!lv.pts.has(id)) lv.pts.set(id, p); return id; };
      const tE = () => pt(j*w+i, [X(i + (L-a)/(b-a)), Y(j)]);
      const bE = () => pt((j+1)*w+i, [X(i + (L-d)/(c-d)), Y(j+1)]);
      const lE = () => pt(H0 + j*w+i, [X(i), Y(j + (L-a)/(d-a))]);
      const rE = () => pt(H0 + j*w+i+1, [X(i+1), Y(j + (L-b)/(c-b))]);
      const S = (p, q) => lv.segs.push(p(), q()), ctr = (a+b+c+d)/4 >= L;
      switch(idx){
        case 1: case 14: S(lE, bE); break;
        case 2: case 13: S(bE, rE); break;
        case 3: case 12: S(lE, rE); break;
        case 4: case 11: S(tE, rE); break;
        case 6: case 9:  S(tE, bE); break;
        case 7: case 8:  S(lE, tE); break;
        case 5: if(ctr){ S(lE, tE); S(bE, rE); } else { S(tE, rE); S(lE, bE); } break;
        case 10: if(ctr){ S(tE, rE); S(lE, bE); } else { S(lE, tE); S(bE, rE); } break;
      }
    }
  }
  const out = [];
  for(const [k, lv] of levels){
    const segs = lv.segs, ns = segs.length/2, used = new Uint8Array(ns), at = new Map();
    for(let s=0;s<ns;s++) for(const e of [segs[2*s], segs[2*s+1]]){ const l = at.get(e); if(l) l.push(s); else at.set(e, [s]); }
    const next = (e) => { for(const s of at.get(e) || []) if(!used[s]){ used[s] = 1; return segs[2*s] === e ? segs[2*s+1] : segs[2*s]; } return null; };
    for(let s=0;s<ns;s++){ if(used[s]) continue; used[s] = 1;
      const fwd = [segs[2*s], segs[2*s+1]];
      for(let e; (e = next(fwd[fwd.length-1])) !== null;) fwd.push(e);
      const back = []; for(let e, cur = fwd[0]; (e = next(cur)) !== null; cur = e) back.push(e);
      const ids = back.reverse().concat(fwd);
      const pts = simplify(ids.map(id => lv.pts.get(id)), cell*0.25);
      if(pts.length >= 2) out.push({elev: k*interval, pts}); }
  }
  return out;
}
