/* ---- type-ahead (user: "like GIS sites — the address fills in as you type"), for addresses, parcel #s and owner names.
   The app's own index (worker/idx.js, built by the "Build search index" GitHub Action from the state's data) is split into
   small sorted pieces; the shard boundaries load once per kind, then only the piece(s) that can hold what's typed (cached).
   Tapping a suggestion picks the parcel (address → the parcel at that point; parcel # / owner → county + parcel #).
   Enter still runs the full search (search.js), which also works if the index isn't reachable. */
const SUG = {man: {}, shard: new Map(), seq: 0, timer: 0};
function sugMan(t, fresh){   // fresh: the index was rebuilt since this list was fetched (a shard of the old version is gone) — ask the server again
  if(fresh) delete SUG.man[t];
  return SUG.man[t] || (SUG.man[t] = fetch("/api/idx/m/" + t, fresh ? {cache: "reload"} : {}).then(r => r.ok ? r.json() : null).catch(() => null)
    .then(m => { if(!m) setTimeout(() => { delete SUG.man[t]; }, 60e3); return m; })); }
function sugShard(t, v, i){
  const k = t + "/" + v + "/" + i;
  if(!SUG.shard.has(k)){
    SUG.shard.set(k, fetch(`/api/idx/z/${t}/${v}/${i}`).then(r => r.status === 404 ? null : r.ok ? r.arrayBuffer().then(unpack).then(x => x.split("\n")) : Promise.reject())
      .catch(() => { SUG.shard.delete(k); return []; }));
    if(SUG.shard.size > 80) SUG.shard.delete(SUG.shard.keys().next().value); }
  return SUG.shard.get(k); }
async function unpack(buf){   // a shard is gzip text; unpack it here (also copes if something on the way already did)
  const u = new Uint8Array(buf); if(!(u[0] === 0x1f && u[1] === 0x8b)) return new TextDecoder().decode(u);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).text(); }
async function sugFind(t, key, want, keep, again){   // the first `want` records whose key starts with `key` (keep = county filter)
  const m = await sugMan(t, again); if(!m || !key) return [];
  const b = m.b; let lo = 0, hi = b.length - 1, s = 0;
  while(lo <= hi){ const mid = (lo + hi) >> 1; if(b[mid] < key){ s = mid; lo = mid + 1; } else hi = mid - 1; }   // last piece starting before the key
  const out = [], seen = new Set();   // an address can sit under two keys (with and without N/S/E/W): count it once
  for(let n = 0; n < 4 && s < b.length; n++, s++){
    if(n && !(b[s] <= key || b[s].startsWith(key))) break;   // the next piece starts past anything that could match
    const lines = await sugShard(t, m.v, s);
    if(lines === null){ SUG.shard.delete(t + "/" + m.v + "/" + s); return again ? out : sugFind(t, key, want, keep, true); }   // that version is gone: new list, once
    for(const l of lines){
      const k = l.slice(0, l.indexOf("\t"));
      if(k.startsWith(key)){ const f = l.split("\t"), id = l.slice(k.length); if(seen.has(id)) continue; seen.add(id); if(!keep || keep(f)){ out.push(f); if(out.length >= want) return out; } }
      else if(k > key) return out; } }
  return out; }
const PARTIAL = Object.keys(ST_WORDS).concat(["STATE", "COUNTY", "ROUTE"]);
const cName = i => COUNTIES[+i] || "";
const sugAddr = f => { const t = addrCase(f[1]); return {k: "Address", t, m: [addrCase(f[2]) + ", OH" + (f[3] ? " " + f[3] : ""), f[4] !== "" ? cName(f[4]) + " Co." : ""].filter(Boolean).join(" · "), go: () => pickAt(+f[5], +f[6], t)}; };
const sugPin = f => ({k: "Parcel", t: f[1], m: [cName(f[2]) && cName(f[2]) + " Co.", addrCase(f[3]), addrCase(f[4])].filter(Boolean).join(" · "), go: () => pickPin({COUNTY: cName(f[2]), PIN: f[1]})});
const sugOwn = f => ({k: "Owner", t: f[1], m: [cName(f[2]), f[3], [addrCase(f[4]), addrCase(f[5])].filter(Boolean).join(", "), f[6] ? f[6] + " ac" : ""].filter(Boolean).join(" · "), go: () => pickPin({COUNTY: cName(f[2]), PIN: f[3]})});
async function suggest(){
  const text = $("q").value, seq = ++SUG.seq, tt = text.trim();
  if(tt.length < 2 || looksLikeCoords(tt)){ if($("sres").classList.contains("sugs")) $("sres").hidden = true; return; }
  const county = $("county").value, ci = county ? String(COUNTIES.indexOf(county)) : "", inC = p => f => !ci || f[p] === ci;
  const jobs = [];
  if(/^\d+[A-Za-z]?\s+\S/.test(tt)){   // house number + street
    const keys = [normA(tt)], w = tt.toUpperCase().split(/\s+/), last = w[w.length - 1];
    if(!/\s$/.test(text) && w.length > 2 && PARTIAL.some(p => p.startsWith(last) && p !== last)) keys.push(normA(w.slice(0, -1).join(" ")));   // "…Shifferly Ro" = "…Shifferly Road" half typed
    jobs.push(Promise.all(keys.map(k => sugFind("a", k, 8, inC(4)))).then(r => r.flat().map(sugAddr))); }
  else if(/^\d+[A-Za-z]?$/.test(tt)) jobs.push(sugFind("a", normA(tt) + (/\d$/.test(tt) ? " " : ""), 8, inC(4)).then(r => r.map(sugAddr)));   // "5541" = house number 5541 (not 55410…)
  if(/\d/.test(tt) && !/\s\S+\s/.test(tt) && normP(tt).length >= 3){   // parcel #: digits, at most one space; numbers written the way it was typed ("04-00191…") first
    const typed = tt.toUpperCase().replace(/\s+/g, "");
    jobs.push(sugFind("p", normP(tt), 40, inC(2)).then(r => r.sort((a, b) => (b[1].toUpperCase().startsWith(typed) ? 1 : 0) - (a[1].toUpperCase().startsWith(typed) ? 1 : 0)).slice(0, 6).map(sugPin))); }
  if(/^[A-Za-z]/.test(tt)){ const k = normO(tt), w = k.split(" ");
    jobs.push(Promise.all([sugFind("o", k, 8, inC(2)), w.length > 1 ? sugFind("o", [w[w.length - 1], ...w.slice(0, -1)].join(" "), 6, inC(2)) : []]).then(r => r.flat().map(sugOwn))); }
  const got = (await Promise.all(jobs)).flat(); if(seq !== SUG.seq || $("q").value !== text) return;
  const seen = new Set(), list = got.filter(r => { const k = r.k + "|" + r.t + "|" + r.m; if(seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
  if(!list.length){ if($("sres").classList.contains("sugs")){ rows = []; $("results").textContent = ""; $("sres").hidden = true; } return; }   // nothing: don't leave the last list up
  rows = list; renderResults(tt); $("sres").hidden = false;
  status(county ? `In ${county} County` : ""); $("sres").classList.add("sugs"); }
$("q").addEventListener("input", () => { clearTimeout(SUG.timer); SUG.timer = setTimeout(suggest, 120); });
$("f").addEventListener("submit", () => { SUG.seq++; clearTimeout(SUG.timer); $("sres").classList.remove("sugs"); }, true);   // Enter = the full search
$("county").addEventListener("change", () => { if($("q").value.trim().length >= 3 && !/^Search/.test($("status").textContent)) suggest(); });
