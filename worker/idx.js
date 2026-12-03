/* Ohio Soil Mapper — type-ahead search index (addresses, parcel numbers, owner names), served from D1.
   Built by the GitHub Action .github/workflows/build-index.yml (tools/index/build.mjs): it downloads the state's
   911 address points, the statewide parcels and ODNR's owner names, sorts them into small gzip "shards" and uploads
   them here. Uploads are proven to come from that workflow by GitHub's own signed OIDC token (no secret anywhere).
   Each index type has its own database so none gets near D1's size limit: IDXA addresses, IDXP parcel #s, IDXO owners.
   A build uploads a new version next to the live one, then /done switches to it and drops the old rows. */

const REPO_ID = "1480802063";            // austintroyer/Ohio-Soil-Mapper (the id survives renames)
const AUD = "ohio-soil-mapper-index";
const TYPES = {a: "IDXA", p: "IDXP", o: "IDXO"};
const json = (o, status = 200, cache = "no-store") => new Response(JSON.stringify(o), {status, headers: {"content-type": "application/json", "cache-control": cache}});
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(s.length + (4 - s.length % 4) % 4, "=")), c => c.charCodeAt(0));

let gh = null, ghAt = 0;
async function ghKey(kid){
  if(!gh || Date.now() - ghAt > 3600e3 || !gh.keys.some(k => k.kid === kid)){
    const r = await fetch("https://token.actions.githubusercontent.com/.well-known/jwks"); if(!r.ok) throw new Error("couldn't reach GitHub");
    gh = await r.json(); ghAt = Date.now(); }
  const k = gh.keys.find(k => k.kid === kid); if(!k) return null;
  return crypto.subtle.importKey("jwk", {kty: k.kty, n: k.n, e: k.e, alg: "RS256", ext: true}, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"]);
}
async function fromWorkflow(req, env){   // true only for a GitHub Actions run of this repo's main branch
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if(env.TEST_AUTH === "yes-local-tests-only" && tok === "test:index") return true;
  const [h, p, s] = tok.split("."); if(!s) return false;
  let head, body; try { head = JSON.parse(new TextDecoder().decode(b64u(h))); body = JSON.parse(new TextDecoder().decode(b64u(p))); } catch(e){ return false; }
  if(head.alg !== "RS256") return false;
  const key = await ghKey(head.kid); if(!key) return false;
  if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(s), new TextEncoder().encode(h + "." + p))) return false;
  const now = Math.floor(Date.now()/1000), aud = [].concat(body.aud || []);
  return body.iss === "https://token.actions.githubusercontent.com" && aud.includes(AUD) && String(body.repository_id) === REPO_ID &&
    body.ref === "refs/heads/main" && !(body.exp && now > body.exp + 30) && !(body.nbf && now < body.nbf - 30);
}

let ready = null;
function schema(env){
  return ready || (ready = Promise.all([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS idx_meta (k TEXT PRIMARY KEY, v TEXT)").run(),
    ...Object.values(TYPES).filter(b => env[b]).map(b => env[b].prepare("CREATE TABLE IF NOT EXISTS idx (v TEXT NOT NULL, i INTEGER NOT NULL, body BLOB NOT NULL, PRIMARY KEY (v, i))").run())
  ]).catch(e => { ready = null; throw e; }));
}
const getMeta = async (env, k) => { const r = await env.DB.prepare("SELECT v FROM idx_meta WHERE k = ?").bind(k).first(); return r ? JSON.parse(r.v) : null; };
const setMeta = (env, k, v) => env.DB.prepare("INSERT INTO idx_meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();
let live = null, liveAt = 0;
async function current(env){ if(!live || Date.now() - liveAt > 60e3){ live = await getMeta(env, "live"); liveAt = Date.now(); } return live; }

export async function idxRoute(req, env, path, ctx){
  if(!Object.values(TYPES).every(b => env[b])) return json({error: "The search index isn't set up yet."}, 503);
  await schema(env);

  // public: what's live, and the build log (so a build can be watched without GitHub)
  if(path === "/api/idx/status"){ const [l, log] = await Promise.all([current(env), getMeta(env, "log")]);
    return json({live: l ? {v: l.v, built: l.built, stats: l.stats} : null, log: (log || []).slice(-60)}); }
  // public: a type's shard boundaries (first key of each shard)
  let m = /^\/api\/idx\/m\/([apo])$/.exec(path);
  if(m){ const l = await current(env); if(!l) return json({error: "No index yet"}, 404);
    const b = await getMeta(env, "bounds:" + l.v + ":" + m[1]); if(!b) return json({error: "No index yet"}, 404);
    return json({v: l.v, built: l.built, b}, 200, "public, max-age=600"); }
  // public: one shard (gzip text). Versioned URL, so it can be cached for good.
  // (sent as plain gzip bytes that the app unpacks itself: a gzip "content-encoding" didn't survive Cloudflare's cache — the second fetch came back still packed)
  m = /^\/api\/idx\/z\/([apo])\/([A-Za-z0-9]{1,20})\/(\d{1,6})$/.exec(path);
  if(m){ const cache = typeof caches !== "undefined" ? caches.default : null, hit = cache && await cache.match(req); if(hit) return hit;
    const r = await env[TYPES[m[1]]].prepare("SELECT body FROM idx WHERE v = ? AND i = ?").bind(m[2], +m[3]).first();
    if(!r) return json({error: "Not found"}, 404);
    const res = new Response(new Uint8Array(r.body), {headers: {"content-type": "application/octet-stream", "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*"}});
    if(cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(req, res.clone()));
    return res; }

  // the build workflow only from here on
  if(req.method !== "POST") return json({error: "Not found"}, 404);
  if(!await fromWorkflow(req, env)) return json({error: "Not allowed"}, 403);
  if(path === "/api/idx/log"){ const {msg} = await req.json(); const log = (await getMeta(env, "log")) || [];
    log.push(new Date().toISOString().slice(0, 19) + " " + String(msg).slice(0, 300)); await setMeta(env, "log", log.slice(-150)); return json({ok: true}); }
  if(path === "/api/idx/begin"){   // drop anything that isn't the live version (a build that died half way)
    const l = await current(env), keep = l ? l.v : "";
    for(const b of Object.values(TYPES)) await env[b].prepare("DELETE FROM idx WHERE v != ?").bind(keep).run();
    return json({ok: true, live: keep}); }
  if(path === "/api/idx/put"){   // body: 4-byte header length, JSON header [{t, i, n}], then the gzip shards back to back
    const v = new URL(req.url).searchParams.get("v") || ""; if(!/^[A-Za-z0-9]{1,20}$/.test(v)) return json({error: "Bad version"}, 400);
    const buf = new Uint8Array(await req.arrayBuffer()), hl = new DataView(buf.buffer).getUint32(0);
    const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl))), by = {};
    let o = 4 + hl;
    for(const s of head){ if(!TYPES[s.t]) return json({error: "Bad type"}, 400);
      (by[s.t] = by[s.t] || []).push(env[TYPES[s.t]].prepare("INSERT OR REPLACE INTO idx (v, i, body) VALUES (?, ?, ?)").bind(v, s.i, buf.slice(o, o + s.n).buffer)); o += s.n; }
    for(const t in by) await env[TYPES[t]].batch(by[t]);
    return json({ok: true, n: head.length}); }
  if(path === "/api/idx/done"){   // {v, built, stats, bounds: {a: [...], p: [...], o: [...]}} → switch to it, drop the old one
    const b = await req.json(); if(!/^[A-Za-z0-9]{1,20}$/.test(b.v || "")) return json({error: "Bad version"}, 400);
    for(const t of Object.keys(TYPES)){ const n = await env[TYPES[t]].prepare("SELECT COUNT(*) AS n FROM idx WHERE v = ?").bind(b.v).first();
      if(!n || n.n !== (b.bounds[t] || []).length) return json({error: `Type ${t}: ${n ? n.n : 0} shards stored, ${(b.bounds[t] || []).length} expected`}, 409); }
    const old = await current(env);
    for(const t of Object.keys(TYPES)) await setMeta(env, "bounds:" + b.v + ":" + t, b.bounds[t]);
    await setMeta(env, "live", {v: b.v, built: b.built || Date.now(), stats: b.stats || {}}); live = null;
    for(const bnd of Object.values(TYPES)) await env[bnd].prepare("DELETE FROM idx WHERE v != ?").bind(b.v).run();
    if(old && old.v !== b.v) await env.DB.prepare("DELETE FROM idx_meta WHERE k LIKE ?").bind("bounds:" + old.v + ":%").run();
    return json({ok: true}); }
  return json({error: "Not found"}, 404);
}
