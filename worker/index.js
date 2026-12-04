/* Ohio Soil Mapper — account API (Cloudflare Worker + D1).
   The app's own files in ./public are served by Cloudflare directly; this only runs for /api/… requests.
   Sign-in is Clerk: the app sends the Clerk session token, we check its signature against Clerk's public keys (JWKS),
   so no Clerk secret key is needed here. Jobs are stored per signed-in user; the newest edit wins and the
   version it replaced is kept in job_versions, so nothing is ever silently lost. */

import {idxRoute} from "./idx.js";
import {demRoute} from "./dem.js";

const MAX_BODY = 1_800_000;   // D1 rows max out at 2 MB
const json = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {"content-type": "application/json", "cache-control": "no-store"}});

let schemaReady = null;
function ensureSchema(db){
  return schemaReady || (schemaReady = db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS jobs (owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0, name TEXT, sub TEXT, data TEXT, PRIMARY KEY (owner, id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS job_versions (owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL,
      saved_at INTEGER NOT NULL, why TEXT, data TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS job_versions_job ON job_versions (owner, id, saved_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS settings (owner TEXT PRIMARY KEY, updated INTEGER NOT NULL, data TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS job_maps (owner TEXT NOT NULL, id TEXT NOT NULL, part INTEGER NOT NULL, updated INTEGER NOT NULL,
      meta TEXT, b64 TEXT NOT NULL, PRIMARY KEY (owner, id, part))`),
    // report numbers YYYY-NNNN per evaluator: next = the number the next signed report gets, used = the highest handed out
    db.prepare(`CREATE TABLE IF NOT EXISTS report_counters (owner TEXT NOT NULL, year INTEGER NOT NULL, next INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (owner, year))`),
    // every signed PDF of a job (rev 1, 2, …), kept until the job is deleted; base64 pieces like the map picture
    db.prepare(`CREATE TABLE IF NOT EXISTS job_reports (owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, part INTEGER NOT NULL,
      at INTEGER NOT NULL, meta TEXT, b64 TEXT NOT NULL, PRIMARY KEY (owner, id, rev, part))`),
    // the job's Documents area (user): files added to a job (site plan, permit application…), base64 pieces like the map picture
    db.prepare(`CREATE TABLE IF NOT EXISTS job_docs (owner TEXT NOT NULL, id TEXT NOT NULL, doc TEXT NOT NULL, part INTEGER NOT NULL,
      at INTEGER NOT NULL, meta TEXT, b64 TEXT NOT NULL, PRIMARY KEY (owner, id, doc, part))`),
    // "send a link" (user): a private link to one signed PDF; the evaluator can turn it off
    db.prepare(`CREATE TABLE IF NOT EXISTS report_links (token TEXT PRIMARY KEY, owner TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL,
      created INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0)`),
    // "email from the app" (user, 2026-12-04): one row per email sent, so one account can't send too many in a day
    db.prepare(`CREATE TABLE IF NOT EXISTS email_log (owner TEXT NOT NULL, at INTEGER NOT NULL, to_addr TEXT NOT NULL, id TEXT, rev INTEGER)`),
  ]).catch(e => { schemaReady = null; throw e; }));
}

/* ---- Clerk session tokens ---- */
function clerkHost(pk){   // pk_test_<base64("something.clerk.accounts.dev$")>
  const m = /^pk_(test|live)_(.+)$/.exec(pk || ""); if(!m) return null;
  try { return atob(m[2]).replace(/\$$/, ""); } catch(e){ return null; }
}
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(s.length + (4 - s.length % 4) % 4, "=")), c => c.charCodeAt(0));
let jwks = null, jwksAt = 0;
async function clerkKey(host, kid){
  if(!jwks || Date.now() - jwksAt > 3600e3 || !jwks.keys.some(k => k.kid === kid)){
    const r = await fetch(`https://${host}/.well-known/jwks.json`); if(!r.ok) throw new Error("couldn't reach Clerk");
    jwks = await r.json(); jwksAt = Date.now(); }
  const k = jwks.keys.find(k => k.kid === kid); if(!k) return null;
  return crypto.subtle.importKey("jwk", k, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"]);
}
async function userFrom(req, env){
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if(env.TEST_AUTH === "yes-local-tests-only" && tok.startsWith("test:")) return tok.slice(5) || null;   // local test server only; never set on Cloudflare
  const host = clerkHost(env.CLERK_PK); if(!host || !tok) return null;
  const [h, p, s] = tok.split("."); if(!s) return null;
  let head, body; try { head = JSON.parse(new TextDecoder().decode(b64u(h))); body = JSON.parse(new TextDecoder().decode(b64u(p))); } catch(e){ return null; }
  if(head.alg !== "RS256") return null;
  const key = await clerkKey(host, head.kid); if(!key) return null;
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(s), new TextEncoder().encode(h + "." + p)); if(!ok) return null;
  const now = Math.floor(Date.now()/1000);
  if(body.exp && now > body.exp + 30) return null;
  if(body.nbf && now < body.nbf - 30) return null;
  if(body.iss && body.iss !== `https://${host}`) return null;
  if(body.azp && env.APP_ORIGINS && !env.APP_ORIGINS.split(",").includes(body.azp)) return null;
  return body.sub || null;
}

/* ---- the API ---- */
async function api(req, env, path){
  if(path === "/api/health") return json({ok: true, accounts: !!clerkHost(env.CLERK_PK), db: !!env.DB, mail: mailReady(env)});
  if(path === "/api/config") return json({clerk: env.CLERK_PK || ""});
  if(!env.DB) return json({error: "The job database isn't set up yet."}, 503);
  const user = await userFrom(req, env);
  if(!user) return json({error: "Please sign in again."}, 401);
  await ensureSchema(env.DB);
  const db = env.DB;

  if(path === "/api/jobs" && req.method === "GET"){   // everything this user has: small rows, no job data
    const {results} = await db.prepare(`SELECT j.id, j.rev, j.updated, j.deleted, j.name, j.sub,
      (SELECT m.updated FROM job_maps m WHERE m.owner = j.owner AND m.id = j.id AND m.part = 0) AS map_at,
      (SELECT group_concat(r.rev) FROM job_reports r WHERE r.owner = j.owner AND r.id = j.id AND r.part = 0) AS reps
      FROM jobs j WHERE j.owner = ? ORDER BY j.updated DESC`).bind(user).all();
    return json({jobs: results});
  }
  if(path === "/api/settings"){   // evaluator profile + preferences, one row per account; newest wins
    if(req.method === "GET"){ const r = await db.prepare("SELECT updated, data FROM settings WHERE owner = ?").bind(user).first();
      return json(r ? {updated: r.updated, data: JSON.parse(r.data || "{}")} : {updated: 0, data: null}); }
    if(req.method === "PUT"){ const raw = await req.text(); if(raw.length > MAX_BODY) return json({error: "Settings too big"}, 413);
      let b; try { b = JSON.parse(raw); } catch(e){ return json({error: "Bad request"}, 400); }
      const cur = await db.prepare("SELECT updated FROM settings WHERE owner = ?").bind(user).first(), updated = +b.updated || Date.now();
      if(cur && cur.updated > updated){ const r = await db.prepare("SELECT updated, data FROM settings WHERE owner = ?").bind(user).first();
        return json({conflict: true, updated: r.updated, data: JSON.parse(r.data || "{}")}, 409); }
      await db.prepare("INSERT INTO settings (owner, updated, data) VALUES (?, ?, ?) ON CONFLICT (owner) DO UPDATE SET updated = excluded.updated, data = excluded.data")
        .bind(user, updated, JSON.stringify(b.data || {})).run();
      return json({updated}); }
    return json({error: "Method not allowed"}, 405);
  }
  if(path === "/api/report-number") return reportNumber(req, db, user);
  const rl = /^\/api\/jobs\/([A-Za-z0-9_-]{1,40})\/reports\/(\d{1,4})\/link$/.exec(path);
  if(rl && req.method === "POST"){   // a new link to this signed PDF (it has to be backed up first)
    const have = await db.prepare("SELECT at FROM job_reports WHERE owner = ? AND id = ? AND rev = ? AND part = 0").bind(user, rl[1], +rl[2]).first();
    if(!have) return json({error: "Back up the signed report first"}, 409);
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(22)), token = Array.from(r, b => abc[b % abc.length]).join("");
    await db.prepare("INSERT INTO report_links (token, owner, id, rev, created) VALUES (?, ?, ?, ?, ?)").bind(token, user, rl[1], +rl[2], Date.now()).run();
    return json({token, url: new URL(req.url).origin + "/r/" + token}); }
  const em = /^\/api\/jobs\/([A-Za-z0-9_-]{1,40})\/reports\/(\d{1,4})\/email$/.exec(path);
  if(em && req.method === "POST") return emailRoute(req, env, db, user, em[1], +em[2]);
  const lk = /^\/api\/links\/([A-Za-z0-9]{10,40})$/.exec(path);
  if(lk && req.method === "DELETE"){ await db.prepare("UPDATE report_links SET off = 1 WHERE token = ? AND owner = ?").bind(lk[1], user).run(); return json({ok: true}); }
  const dr = /^\/api\/jobs\/([A-Za-z0-9_-]{1,40})\/docs\/([A-Za-z0-9_-]{1,40})$/.exec(path);
  if(dr) return docRoute(req, db, user, dr[1], dr[2]);
  const rr = /^\/api\/jobs\/([A-Za-z0-9_-]{1,40})\/reports\/(\d{1,4})$/.exec(path);
  if(rr) return reportRoute(req, db, user, rr[1], +rr[2]);
  const mm = /^\/api\/jobs\/([A-Za-z0-9_-]{1,40})\/map$/.exec(path);
  if(mm) return mapRoute(req, db, user, mm[1]);
  const m = /^\/api\/jobs\/([A-Za-z0-9_-]{1,40})$/.exec(path);
  if(!m) return json({error: "Not found"}, 404);
  const id = m[1];
  const cur = await db.prepare("SELECT id, rev, updated, deleted, name, sub, data FROM jobs WHERE owner = ? AND id = ?").bind(user, id).first();

  if(req.method === "GET"){
    if(!cur) return json({error: "Not found"}, 404);
    return json({...cur, data: cur.data ? JSON.parse(cur.data) : null});
  }
  if(req.method === "PUT"){
    const raw = await req.text(); if(raw.length > MAX_BODY) return json({error: "This job is too big to save to your account."}, 413);
    let b; try { b = JSON.parse(raw); } catch(e){ return json({error: "Bad request"}, 400); }
    const updated = +b.updated || Date.now(), deleted = b.deleted ? 1 : 0, data = deleted ? null : JSON.stringify(b.data ?? null);
    const keep = (row, why) => db.prepare("INSERT INTO job_versions (owner, id, rev, updated, saved_at, why, data) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(user, id, row.rev, row.updated, Date.now(), why, row.data);
    if(cur && cur.rev !== (+b.base_rev || 0) && cur.updated > updated){
      // someone (another phone) saved a newer version since this phone last synced: theirs wins, this one is kept as a version
      await keep({rev: +b.base_rev || 0, updated, data}, "older edit from another device").run();
      return json({conflict: true, job: {...cur, data: cur.data ? JSON.parse(cur.data) : null}}, 409);
    }
    const rev = (cur ? cur.rev : 0) + 1, steps = [];
    if(cur && cur.data) steps.push(keep(cur, deleted ? "deleted" : "replaced"));
    if(deleted) steps.push(db.prepare("DELETE FROM job_maps WHERE owner = ? AND id = ?").bind(user, id), db.prepare("DELETE FROM job_reports WHERE owner = ? AND id = ?").bind(user, id), db.prepare("DELETE FROM report_links WHERE owner = ? AND id = ?").bind(user, id), db.prepare("DELETE FROM job_docs WHERE owner = ? AND id = ?").bind(user, id));
    steps.push(db.prepare(`INSERT INTO jobs (owner, id, rev, updated, deleted, name, sub, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (owner, id) DO UPDATE SET rev = excluded.rev, updated = excluded.updated, deleted = excluded.deleted, name = excluded.name, sub = excluded.sub, data = excluded.data`)
      .bind(user, id, rev, updated, deleted, String(b.name || "").slice(0, 200), String(b.sub || "").slice(0, 300), data));
    // keep the last 20 versions of each job
    steps.push(db.prepare(`DELETE FROM job_versions WHERE owner = ? AND id = ? AND rowid NOT IN
      (SELECT rowid FROM job_versions WHERE owner = ? AND id = ? ORDER BY saved_at DESC LIMIT 20)`).bind(user, id, user, id));
    await db.batch(steps);
    return json({rev});
  }
  return json({error: "Method not allowed"}, 405);
}

/* ---- the saved soil map picture (JPEG) of a job: stored as base64 pieces so each row stays under D1's 2 MB limit ---- */
const PIECE = 1_400_000, MAX_MAP = 12_000_000;
async function mapRoute(req, db, user, id){
  if(req.method === "GET"){
    const {results} = await db.prepare("SELECT part, updated, meta, b64 FROM job_maps WHERE owner = ? AND id = ? ORDER BY part").bind(user, id).all();
    if(!results.length) return json({error: "No map saved"}, 404);
    const bin = atob(results.map(r => r.b64).join("")), out = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new Response(out, {headers: {"content-type": "image/jpeg", "cache-control": "no-store", "x-map-meta": results[0].meta || "{}", "x-map-updated": String(results[0].updated)}});
  }
  if(req.method === "PUT"){
    const buf = new Uint8Array(await req.arrayBuffer()); if(!buf.length) return json({error: "Empty map"}, 400);
    if(buf.length > MAX_MAP) return json({error: "This map picture is too big to back up."}, 413);
    const job = await db.prepare("SELECT deleted FROM jobs WHERE owner = ? AND id = ?").bind(user, id).first();
    if(!job || job.deleted) return json({error: "Back up the job first"}, 409);
    let bin = ""; for(let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const b64 = btoa(bin), updated = +(req.headers.get("x-map-updated") || Date.now()), meta = req.headers.get("x-map-meta") || "{}";
    const steps = [db.prepare("DELETE FROM job_maps WHERE owner = ? AND id = ?").bind(user, id)];
    for(let p = 0, k = 0; p < b64.length; p += PIECE, k++)
      steps.push(db.prepare("INSERT INTO job_maps (owner, id, part, updated, meta, b64) VALUES (?, ?, ?, ?, ?, ?)").bind(user, id, k, updated, k ? null : meta, b64.slice(p, p + PIECE)));
    await db.batch(steps);
    return json({ok: true, updated});
  }
  return json({error: "Method not allowed"}, 405);
}

/* ---- report numbers: POST hands out the next one (one statement, so two devices can never get the same number);
   GET shows it; PUT lets the evaluator set where numbering carries on (never back onto a number already used) ---- */
const fmtNo = (y, n) => `${y}-${String(n).padStart(4, "0")}`;
async function reportNumber(req, db, user){
  const url = new URL(req.url);
  if(req.method === "GET"){ const y = +url.searchParams.get("year") || new Date().getFullYear();
    const r = await db.prepare("SELECT next, used FROM report_counters WHERE owner = ? AND year = ?").bind(user, y).first();
    return json({year: y, next: r ? r.next : 1, used: r ? r.used : 0}); }
  let b = {}; try { b = JSON.parse(await req.text() || "{}"); } catch(e){ return json({error: "Bad request"}, 400); }
  const y = +b.year; if(!(y >= 2000 && y <= 2200)) return json({error: "Bad year"}, 400);
  if(req.method === "POST"){
    const r = await db.prepare(`INSERT INTO report_counters (owner, year, next, used) VALUES (?, ?, 2, 1)
      ON CONFLICT (owner, year) DO UPDATE SET next = report_counters.next + 1, used = report_counters.next RETURNING used`).bind(user, y).first();
    return json({no: fmtNo(y, r.used), year: y, n: r.used}); }
  if(req.method === "PUT"){ const n = Math.floor(+b.next); if(!(n >= 1 && n <= 99999)) return json({error: "Bad number"}, 400);
    const cur = await db.prepare("SELECT used FROM report_counters WHERE owner = ? AND year = ?").bind(user, y).first();
    if(cur && n <= cur.used) return json({conflict: true, error: `${fmtNo(y, cur.used)} has already been used — the next number has to be ${fmtNo(y, cur.used + 1).slice(5)} or higher.`}, 409);
    await db.prepare("INSERT INTO report_counters (owner, year, next, used) VALUES (?, ?, ?, 0) ON CONFLICT (owner, year) DO UPDATE SET next = excluded.next").bind(user, y, n).run();
    return json({year: y, next: n}); }
  return json({error: "Method not allowed"}, 405);
}

/* ---- signed report PDFs: one per revision, never replaced; deleted only with the job ---- */
const MAX_PDF = 20_000_000;
async function reportRoute(req, db, user, id, rev){
  if(req.method === "GET"){
    const {results} = await db.prepare("SELECT part, at, meta, b64 FROM job_reports WHERE owner = ? AND id = ? AND rev = ? ORDER BY part").bind(user, id, rev).all();
    if(!results.length) return json({error: "No signed report"}, 404);
    const bin = atob(results.map(r => r.b64).join("")), out = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new Response(out, {headers: {"content-type": "application/pdf", "cache-control": "no-store", "x-report-meta": results[0].meta || "{}"}});
  }
  if(req.method === "PUT"){
    const buf = new Uint8Array(await req.arrayBuffer()); if(!buf.length) return json({error: "Empty report"}, 400);
    if(buf.length > MAX_PDF) return json({error: "This report is too big to back up."}, 413);
    const job = await db.prepare("SELECT deleted FROM jobs WHERE owner = ? AND id = ?").bind(user, id).first();
    if(!job || job.deleted) return json({error: "Back up the job first"}, 409);
    const have = await db.prepare("SELECT at FROM job_reports WHERE owner = ? AND id = ? AND rev = ? AND part = 0").bind(user, id, rev).first();
    if(have) return json({ok: true, at: have.at, kept: true});   // a signed version is never overwritten
    let bin = ""; for(let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const b64 = btoa(bin), at = +(req.headers.get("x-report-at") || Date.now()), meta = (req.headers.get("x-report-meta") || "{}").slice(0, 2000), steps = [];
    for(let p = 0, k = 0; p < b64.length; p += PIECE, k++)
      steps.push(db.prepare("INSERT INTO job_reports (owner, id, rev, part, at, meta, b64) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(user, id, rev, k, at, k ? null : meta, b64.slice(p, p + PIECE)));
    await db.batch(steps);
    return json({ok: true, at});
  }
  return json({error: "Method not allowed"}, 405);
}

/* ---- a job's documents: GET / PUT (replaces) / DELETE one file ---- */
const MAX_DOC = 10_000_000;
async function docRoute(req, db, user, id, doc){
  if(req.method === "GET"){
    const {results} = await db.prepare("SELECT part, meta, b64 FROM job_docs WHERE owner = ? AND id = ? AND doc = ? ORDER BY part").bind(user, id, doc).all();
    if(!results.length) return json({error: "No such file"}, 404);
    const bin = atob(results.map(r => r.b64).join("")), out = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new Response(out, {headers: {"content-type": "application/octet-stream", "cache-control": "no-store", "x-doc-meta": results[0].meta || ""}});
  }
  if(req.method === "DELETE"){ await db.prepare("DELETE FROM job_docs WHERE owner = ? AND id = ? AND doc = ?").bind(user, id, doc).run(); return json({ok: true}); }
  if(req.method === "PUT"){
    const buf = new Uint8Array(await req.arrayBuffer()); if(!buf.length) return json({error: "Empty file"}, 400);
    if(buf.length > MAX_DOC) return json({error: "This file is too big to back up (10 MB most)."}, 413);
    const job = await db.prepare("SELECT deleted FROM jobs WHERE owner = ? AND id = ?").bind(user, id).first();
    if(!job || job.deleted) return json({error: "Back up the job first"}, 409);
    let bin = ""; for(let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const b64 = btoa(bin), at = Date.now(), meta = (req.headers.get("x-doc-meta") || "").slice(0, 2000);
    const steps = [db.prepare("DELETE FROM job_docs WHERE owner = ? AND id = ? AND doc = ?").bind(user, id, doc)];
    for(let p = 0, k = 0; p < b64.length; p += PIECE, k++)
      steps.push(db.prepare("INSERT INTO job_docs (owner, id, doc, part, at, meta, b64) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(user, id, doc, k, at, k ? null : meta, b64.slice(p, p + PIECE)));
    await db.batch(steps);
    return json({ok: true, at});
  }
  return json({error: "Method not allowed"}, 405);
}

/* ---- email a signed report from the app (user, 2026-12-04) ----
   Sent through Resend (resend.com) when the RESEND_API_KEY secret and the MAIL_FROM variable ("Reports <reports@your-domain>") are set in
   Cloudflare; until then the app says it isn't set up and the evaluator uses their own email app. Only to the evaluator's saved clients (the
   client list kept with their settings), the evaluator's email as Reply-To, at most 60 a day per account. */
const mailReady = env => !!(env.RESEND_API_KEY && env.MAIL_FROM);
const EMAIL_RE = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;
async function emailRoute(req, env, db, user, id, rev){
  if(!mailReady(env)) return json({error: "Sending from the app isn't set up yet — use Open my email app for now.", setup: true}, 503);
  let b; try { b = JSON.parse(await req.text()); } catch(e){ return json({error: "Bad request"}, 400); }
  const to = String(b.to || "").trim(), subject = String(b.subject || "").trim().slice(0, 200), text = String(b.body || "").slice(0, 20000);
  const replyTo = String(b.replyTo || "").trim(), fromName = String(b.fromName || "").replace(/[<>"\r\n]/g, "").trim().slice(0, 80);
  if(!EMAIL_RE.test(to)) return json({error: "That email address doesn't look right."}, 400);
  if(!subject) return json({error: "Put in a subject."}, 400);
  const st = await db.prepare("SELECT data FROM settings WHERE owner = ?").bind(user).first();
  let cts = []; try { const d = JSON.parse((st && st.data) || "{}"); cts = JSON.parse(d.contacts || "[]"); } catch(e){}
  if(!Array.isArray(cts) || !cts.some(c => c && String(c.email || "").trim().toLowerCase() === to.toLowerCase()))
    return json({error: "The app only sends to your saved clients — save this address as a client first (it backs up in a moment), or use Open my email app.", notClient: true}, 403);
  const day = Date.now() - 86400000, n = await db.prepare("SELECT COUNT(*) AS n FROM email_log WHERE owner = ? AND at > ?").bind(user, day).first();
  if(n && n.n >= 60) return json({error: "That's the most emails the app can send in a day — use Open my email app."}, 429);
  const attachments = [];
  if(b.attach !== false){
    const {results} = await db.prepare("SELECT part, meta, b64 FROM job_reports WHERE owner = ? AND id = ? AND rev = ? ORDER BY part").bind(user, id, rev).all();
    if(!results.length) return json({error: "The signed report isn't backed up yet — try again in a moment."}, 409);
    let m = {}; try { m = JSON.parse(decodeURIComponent(results[0].meta || "%7B%7D")); } catch(e){}
    attachments.push({filename: String(m.file || "soil-report.pdf").replace(/[^A-Za-z0-9 _.-]/g, "") || "soil-report.pdf", content: results.map(r => r.b64).join("")}); }
  const from = fromName ? `${fromName} <${String(env.MAIL_FROM).replace(/^.*<|>.*$/g, "")}>` : env.MAIL_FROM;
  const r = await fetch(env.MAIL_API || "https://api.resend.com/emails", {method: "POST", headers: {"authorization": "Bearer " + env.RESEND_API_KEY, "content-type": "application/json"},
    body: JSON.stringify({from, to: [to], subject, text, ...(EMAIL_RE.test(replyTo) ? {reply_to: replyTo} : {}), ...(attachments.length ? {attachments} : {})})});
  if(!r.ok){ let d = ""; try { d = (await r.json()).message || ""; } catch(e){} return json({error: "The email service didn't take it" + (d ? ": " + d : "") + " — use Open my email app.", detail: d}, 502); }
  await db.prepare("INSERT INTO email_log (owner, at, to_addr, id, rev) VALUES (?, ?, ?, ?, ?)").bind(user, Date.now(), to, id, rev).run();
  return json({ok: true});
}

/* ---- the public side of a link: /r/<token> opens the signed PDF (no sign-in); a link that was turned off says so ---- */
const page = (title, msg, status) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f5f2ee;color:#16130f}main{max-width:420px;padding:24px;text-align:center}h1{font-size:20px}</style></head>
<body><main><h1>${title}</h1><p>${msg}</p></main></body></html>`, {status, headers: {"content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex"}});
async function linkRoute(req, env, token){
  if(!env.DB || !/^[A-Za-z0-9]{10,40}$/.test(token)) return page("Report not found", "Check the link in your email — it may have been copied incompletely.", 404);
  await ensureSchema(env.DB);
  const l = await env.DB.prepare("SELECT owner, id, rev, off FROM report_links WHERE token = ?").bind(token).first();
  if(!l) return page("Report not found", "Check the link in your email — it may have been copied incompletely.", 404);
  if(l.off) return page("This link was turned off", "The evaluator turned this link off. Ask them to send the report again.", 410);
  const {results} = await env.DB.prepare("SELECT part, meta, b64 FROM job_reports WHERE owner = ? AND id = ? AND rev = ? ORDER BY part").bind(l.owner, l.id, l.rev).all();
  if(!results.length) return page("Report no longer available", "The evaluator has removed this report. Ask them to send it again.", 410);
  let m = {}; try { m = JSON.parse(decodeURIComponent(results[0].meta || "%7B%7D")); } catch(e){}
  const bin = atob(results.map(r => r.b64).join("")), out = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  const file = String(m.file || "soil-report.pdf").replace(/[^A-Za-z0-9 _.-]/g, "");
  return new Response(out, {headers: {"content-type": "application/pdf", "content-disposition": `inline; filename="${file}"`, "cache-control": "private, no-store", "x-robots-tag": "noindex"}});
}

export default {
  async fetch(req, env, ctx){
    const url = new URL(req.url);
    if(url.pathname.startsWith("/api/idx/")){   // type-ahead search index (worker/idx.js)
      try { return await idxRoute(req, env, url.pathname, ctx); }
      catch(e){ return json({error: "Search index error", detail: String(e && e.message || e)}, 500); }
    }
    if(url.pathname.startsWith("/api/dem/")){   // elevation squares for contours, cached on our side (worker/dem.js)
      try { return await demRoute(req, env, ctx, url.pathname); }
      catch(e){ return new Response("Elevation error: " + String(e && e.message || e), {status: 502}); }
    }
    if(url.pathname.startsWith("/r/")){   // a report link from an email
      try { return await linkRoute(req, env, url.pathname.slice(3)); }
      catch(e){ return page("Something went wrong", "Please try the link again in a minute.", 500); }
    }
    if(url.pathname.startsWith("/api/")){
      try { return await api(req, env, url.pathname); }
      catch(e){ return json({error: "Something went wrong on the server — your jobs are still on your phone.", detail: String(e && e.message || e)}, 500); }
    }
    return env.ASSETS.fetch(req);
  }
};
export {clerkHost, userFrom, ensureSchema};
