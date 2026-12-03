// Builds the app's type-ahead search index and uploads it to the app's Cloudflare Worker (worker/idx.js).
// Run by .github/workflows/build-index.yml (GitHub Actions: needs the open internet, which the build sandbox doesn't have).
//   node --max-old-space-size=12000 tools/index/build.mjs
// Sources (all public state data, nothing goes into git):
//   a = Ohio 911 address points (LBRS, maps.ohio.gov)  → "18488 SHIFFERLY RD" + city/ZIP/county/lat-lon
//   p = OGRIP statewide parcels                          → parcel # + county + site address
//   o = ODNR statewide parcels (OWNER1/OWNER2)           → owner name + county + parcel # (+ site address from OGRIP)
// Each kind is sorted by its search key and cut into ~2,500-line gzip shards; the app loads the shard boundaries once and then
// only the one or two shards that can hold what's being typed. Env: SITE (default the live app), FAKE=1 (made-up data, for tests),
// TOKEN (fixed upload token, for tests; on GitHub the workflow's OIDC token is used).
import zlib from "node:zlib";
import {normA, normO, normP, COUNTIES, situsSplit} from "./keys.mjs";

const SITE = process.env.SITE || "https://fragrant-king-2f22.saltcreekseptic.workers.dev";
const FAKE = process.env.FAKE === "1", AUD = "ohio-soil-mapper-index";
const SRC = {
  a: "https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_Statewide_LBRS_Address_Points/FeatureServer/0/query",
  p: "https://services2.arcgis.com/MlJ0G8iWUyC7jAmu/arcgis/rest/services/OhioStatewidePacels_full_view/FeatureServer/0/query",
  o: "https://gis.ohiodnr.gov/arcgis/rest/services/OIT_Services/odnr_landbase_v2/MapServer/4/query",
  county: "https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_County_Boundaries_Land_Only/FeatureServer/0/query"};
const SHARD = 2500, DUP_CAP = 100, PUT_BYTES = 450_000;   // small uploads: Cloudflare's free plan allows a Worker only a little CPU per request
const cIdx = new Map(COUNTIES.map((c, i) => [c.toUpperCase(), i]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s ?? "").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim();
const t0 = Date.now(), mins = () => ((Date.now() - t0)/60000).toFixed(1) + " min";

/* ---- upload auth: GitHub's OIDC token (fresh every few minutes) ---- */
let tok = null, tokAt = 0;
async function token(){
  if(process.env.TOKEN) return process.env.TOKEN;
  if(tok && Date.now() - tokAt < 3*60e3) return tok;
  const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, t = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if(!u || !t) throw new Error("No OIDC token: run this from the GitHub workflow (permissions: id-token: write), or set TOKEN for tests");
  const r = await fetch(u + "&audience=" + AUD, {headers: {authorization: "bearer " + t}}); if(!r.ok) throw new Error("OIDC token: HTTP " + r.status);
  tok = (await r.json()).value; tokAt = Date.now(); return tok; }
async function site(path, body, type = "application/json"){
  for(let k = 0; ; k++){
    try { const r = await fetch(SITE + path, {method: "POST", headers: {authorization: "Bearer " + await token(), "content-type": type}, body: type === "application/json" ? JSON.stringify(body) : body});
      const txt = await r.text(); if(r.ok) return JSON.parse(txt || "{}");
      const why = (/<title>([^<]*)/i.exec(txt) || [])[1] || txt.slice(0, 300), cf = (/error code:? *(\d{3,4})/i.exec(txt) || [])[1];
      const err = new Error(`${path.split("?")[0]}: HTTP ${r.status} ${why}${cf ? " (Cloudflare error " + cf + ")" : ""}`);
      if(r.status < 500 || k >= 8) throw err; console.log("  retry " + (k + 1) + ": " + err.message); }
    catch(e){ if(k >= 8 || /HTTP 4/.test(e.message)) throw e; }
    await sleep(Math.min(60e3, 3000 * 2 ** k)); } }
async function log(msg){ console.log(mins(), msg); try { await site("/api/idx/log", {msg}); } catch(e){ console.log("  (log upload failed: " + e.message + ")"); } }

/* ---- downloading: OBJECTID ranges in parallel; a range that hits the server's record limit is split in two ---- */
async function query(url, params){
  for(let k = 0; ; k++){
    try { const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 90e3);
      const r = await fetch(url, {method: "POST", signal: ctl.signal, headers: {"content-type": "application/x-www-form-urlencoded"}, body: new URLSearchParams({...params, f: "json"})});
      clearTimeout(to); const j = await r.json(); if(j.error) throw new Error(JSON.stringify(j.error).slice(0, 200)); return j; }
    catch(e){ if(k >= 7) throw new Error(`${url.split("/services/")[1]} ${params.where}: ${e.message}`); await sleep(1500 * 2 ** k); } } }
async function idRange(url, oid){
  const j = await query(url, {where: "1=1", outStatistics: JSON.stringify([{statisticType: "min", onStatisticField: oid, outStatisticFieldName: "lo"}, {statisticType: "max", onStatisticField: oid, outStatisticFieldName: "hi"}])});
  const a = j.features[0].attributes; return [a.lo ?? a.LO, a.hi ?? a.HI]; }
async function download(name, url, oid, width, params, onRows, conc = 8){
  const [lo, hi] = await idRange(url, oid), todo = [];
  for(let a = lo; a <= hi; a += width) todo.push([a, Math.min(hi + 1, a + width)]);
  const total = todo.length; let done = 0, rows = 0, next = 0.1;
  await log(`${name}: ${total} pieces (ids ${lo}–${hi})`);
  async function piece([a, b]){
    const j = await query(url, {...params, where: `${oid} >= ${a} AND ${oid} < ${b}`});
    if(j.exceededTransferLimit && b - a > 1){ const m = Math.floor((a + b)/2); await piece([a, m]); await piece([m, b]); return; }
    rows += (j.features || []).length; onRows(j.features || []); }
  await Promise.all(Array.from({length: conc}, async () => { while(todo.length){ await piece(todo.shift()); done++;
    if(done/total >= next){ next += 0.1; await log(`${name}: ${Math.round(100*done/total)}% (${rows.toLocaleString()} records, ${mins()})`); } } }));
  return rows; }

/* ---- shards ---- */
function shards(lines){   // lines: "key\tdata…" → sorted, duplicates capped, cut into gzip pieces + boundaries
  lines.sort(); const out = [], bounds = []; let cur = [], prevKey = null, dup = 0, lastKey = "";
  const key = l => l.slice(0, l.indexOf("\t"));
  const flush = () => { if(!cur.length) return; const first = key(cur[0]);
    let b = first; for(let n = 1; n <= first.length; n++){ const p = first.slice(0, n); if(p > lastKey){ b = p; break; } }
    bounds.push(out.length ? b : ""); out.push(zlib.gzipSync(Buffer.from(cur.join("\n")), {level: 9})); lastKey = key(cur[cur.length - 1]); cur = []; };
  for(const l of lines){ const k = key(l); dup = k === prevKey ? dup + 1 : 0; prevKey = k; if(dup >= DUP_CAP) continue;
    cur.push(l); if(cur.length >= SHARD) flush(); }
  flush(); return {gz: out, bounds}; }
async function upload(v, t, {gz}){
  let bytes = 0, i = 0, sent = 0, next = 0.25;
  while(i < gz.length){
    const part = []; let size = 0;   // whole shards, ~450 KB a request
    while(i + part.length < gz.length){ const g = gz[i + part.length]; if(part.length && size + g.length > PUT_BYTES) break; part.push(g); size += g.length; }
    const head = Buffer.from(JSON.stringify(part.map((g, k) => ({t, i: i + k, n: g.length})))), len = Buffer.alloc(4); len.writeUInt32BE(head.length);
    const body = Buffer.concat([len, head, ...part]); bytes += body.length;
    await site("/api/idx/put?v=" + v, body, "application/octet-stream"); i += part.length; sent += part.length;
    if(sent/gz.length >= next && i < gz.length){ next += 0.25; await log(`  uploading ${t}: ${Math.round(100*sent/gz.length)}% (${mins()})`); } }
  return bytes; }

/* ---- made-up data for local tests (FAKE=1) ---- */
function fakeRows(kind){
  const st = ["SHIFFERLY RD", "MAIN ST", "N HIGH ST", "OAK AVE", "SYLVAN SHORES DR"], cities = ["NORTH LAWRENCE 44666", "WOOSTER 44691", "COLUMBUS 43215"];
  const own = ["TROYER STEVEN D & KIMBERLY L", "MILLER JOHN", "SMITH JANE A", "TROYER ALVIN J", "YODER LLC"], out = [];
  for(let i = 0; i < 6000; i++){ const n = 100 + i, s = st[i % st.length], cty = ["Wayne", "Holmes", "Franklin"][i % 3];
    if(kind === "p") out.push({attributes: {County: cty, LocalParcelID: `04-${String(i).padStart(5, "0")}.000`, SitusAddressAll: `${n}  ${s}  ${cities[i % 3]}`}});
    if(kind === "o") out.push({attributes: {COUNTY: cty, PIN: `04-${String(i).padStart(5, "0")}.000`, OWNER1: own[i % own.length] + (i > 4 ? " " + i : ""), OWNER2: i % 7 ? "" : "DOE MARY", ASSR_ACRES: (i % 50)/3}});
    if(kind === "a") out.push({attributes: {addr_num: n, str_pre: s.startsWith("N ") ? "N" : " ", str_name: s.replace(/^N /, "").replace(/ (RD|ST|AVE|DR)$/, ""), str_type: s.split(" ").pop(), usps_city: cities[i % 3].replace(/ \d+$/, ""), zip: cities[i % 3].slice(-5), county: "WAY"}, geometry: {x: -81.9 + i*1e-5, y: 40.8}}); }
  return out; }

/* ---- main ---- */
const v = "v" + new Date().toISOString().replace(/\D/g, "").slice(0, 12), stats = {};
await log(`build ${v} starting${FAKE ? " (FAKE test data)" : ""}`);
await site("/api/idx/begin", {v});
const bounds = {};
async function finish(t, lines, what){
  const n = lines.length, sh = shards(lines); lines.length = 0;
  const bytes = await upload(v, t, sh); bounds[t] = sh.bounds;
  stats[t] = {entries: n, shards: sh.gz.length, mb: +(bytes/1048576).toFixed(1)};
  await log(`${what}: ${n.toLocaleString()} entries → ${sh.gz.length} shards, ${stats[t].mb} MB uploaded (${mins()})`); }
const cI = c => { const i = cIdx.get(String(c || "").toUpperCase().trim()); return i == null ? "" : i; };

// 1) parcels (also the site address for each owner record)
const siteOf = new Map(), P = [];
const takeP = fs => { for(const f of fs){ const a = f.attributes, pin = clean(a.LocalParcelID), k = normP(pin); if(!k) continue;
  const [street, city] = situsSplit(a.SitusAddressAll), ci = cI(a.County);
  siteOf.set(ci + "|" + pin, street + "\t" + city); P.push(`${k}\t${pin}\t${ci}\t${clean(street)}\t${clean(city)}`); } };
if(FAKE) takeP(fakeRows("p")); else await download("parcels", SRC.p, "OBJECTID", 2000, {outFields: "County,LocalParcelID,SitusAddressAll", returnGeometry: "false"}, takeP);
await finish("p", P, "parcel #s");

// 2) owners
const O = [];
const takeO = fs => { for(const f of fs){ const a = f.attributes, pin = clean(a.PIN), ci = cI(a.COUNTY), s = siteOf.get(ci + "|" + pin) || "\t", ac = a.ASSR_ACRES ? (+a.ASSR_ACRES).toFixed(2) : "";
  const names = [clean(a.OWNER1), clean(a.OWNER2)].filter(Boolean);
  names.forEach((nm, j) => { const k = normO(nm); if(!k || (j && k === normO(names[0]))) return; O.push(`${k}\t${nm}\t${ci}\t${pin}\t${s}\t${ac}`); }); } };
if(FAKE) takeO(fakeRows("o")); else await download("owners", SRC.o, "OBJECTID", 1000, {outFields: "OWNER1,OWNER2,PIN,COUNTY,ASSR_ACRES", returnGeometry: "false"}, takeO, 6);
siteOf.clear();
await finish("o", O, "owner names");

// 3) addresses (county comes as a 3-letter code: looked up once per code from the county outlines)
const A = [], codePt = new Map();
const takeA = fs => { for(const f of fs){ const a = f.attributes, g = f.geometry; if(!g || a.addr_num == null || !clean(a.str_name)) continue;
  const num = clean(a.addr_num) + clean(a.addnum_suf), pre = clean(a.str_pre), rest = [clean(a.str_name), clean(a.str_type), clean(a.str_suffix)].filter(Boolean).join(" ");
  const disp = [num, pre, rest].filter(Boolean).join(" "), code = clean(a.county).toUpperCase(), data = `${disp}\t${clean(a.usps_city)}\t${clean(a.zip)}\t@${code}\t${(+g.y).toFixed(6)}\t${(+g.x).toFixed(6)}`;
  if(code && !codePt.has(code)) codePt.set(code, [g.x, g.y]);
  const k1 = normA(disp); A.push(k1 + "\t" + data);
  if(pre){ const k2 = normA(num + " " + rest); if(k2 !== k1) A.push(k2 + "\t" + data); } } };
if(FAKE) takeA(fakeRows("a")); else await download("addresses", SRC.a, "objectid", 4000, {outFields: "addr_num,addnum_suf,str_pre,str_name,str_type,str_suffix,usps_city,zip,county", returnGeometry: "true", outSR: "4326", geometryPrecision: "6"}, takeA);
const codeCounty = new Map();
for(const [code, [x, y]] of codePt){
  if(FAKE){ codeCounty.set(code, cI("Wayne")); continue; }
  try { const j = await query(SRC.county, {geometry: `${x},${y}`, geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects", outFields: "name", returnGeometry: "false"});
    const nm = ((j.features || [])[0] || {attributes: {}}).attributes.name; codeCounty.set(code, cI(nm)); } catch(e){ codeCounty.set(code, ""); } }
await log("address county codes: " + [...codeCounty].map(([c, i]) => c + "=" + (COUNTIES[i] || "?")).join(" "));
for(let i = 0; i < A.length; i++) A[i] = A[i].replace(/\t@([A-Z]*)\t/, (m, c) => "\t" + (codeCounty.get(c) ?? "") + "\t");
await finish("a", A, "addresses");

await site("/api/idx/done", {v, built: Date.now(), stats, bounds});
await log(`build ${v} is live (${mins()}): ` + JSON.stringify(stats));
