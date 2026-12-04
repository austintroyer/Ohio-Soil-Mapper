// Local test server: serves public/ and runs worker/index.js for /api/… against a SQLite file that stands in for Cloudflare D1.
// node tests/devserver.mjs [port] [dbfile]   (test sign-in: Authorization "Bearer test:<user>")
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker/index.js";

const port = +(process.argv[2] || 8787), dbFile = process.argv[3] || ":memory:";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../public");
const fix = a => a.map(x => x instanceof ArrayBuffer ? new Uint8Array(x) : x);   // D1 takes ArrayBuffer for BLOBs, node:sqlite a Uint8Array
function d1(sql){
const stmt = (q, args = []) => ({
  bind: (...a) => stmt(q, fix(a)),
  all: async () => ({results: sql.prepare(q).all(...args)}),
  first: async () => sql.prepare(q).get(...args) ?? null,
  run: async () => { sql.prepare(q).run(...args); return {success: true}; },
});
return {prepare: q => stmt(q), batch: async list => { sql.exec("BEGIN"); try { for(const s of list) await s.run(); sql.exec("COMMIT"); } catch(e){ sql.exec("ROLLBACK"); throw e; } return []; }};
}
const DB = d1(new DatabaseSync(dbFile)), IDXA = d1(new DatabaseSync(":memory:")), IDXP = d1(new DatabaseSync(":memory:")), IDXO = d1(new DatabaseSync(":memory:"));
const types = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json", ".json": "application/json"};
const ASSETS = {fetch: async req => { let p = decodeURIComponent(new URL(req.url).pathname); if(p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if(!f.startsWith(root) || !fs.existsSync(f)) return new Response("Not found", {status: 404});
  return new Response(fs.readFileSync(f), {headers: {"content-type": types[path.extname(f)] || "application/octet-stream"}}); }};
const env = {DB, IDXA, IDXP, IDXO, ASSETS, CLERK_PK: "", TEST_AUTH: "yes-local-tests-only", OFFLINE: false,
  ...(process.env.MAIL_API ? {MAIL_API: process.env.MAIL_API, RESEND_API_KEY: "test-key", MAIL_FROM: "Ohio Soil Mapper <reports@example.test>"} : {})};   // tests/email_app.py: a fake email service

http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const url = `http://localhost:${port}${req.url}`;
  if(env.OFFLINE && req.url.startsWith("/api/")){ res.writeHead(503); res.end(); return; }
  if(req.url === "/__offline" || req.url === "/__online"){ env.OFFLINE = req.url === "/__offline"; res.end("ok"); return; }
  const r = new Request(url, {method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks)});
  const out = /^\/(api|r)\//.test(new URL(url).pathname) ? await worker.fetch(r, env) : await ASSETS.fetch(r);   // /r/<token> = report links
  res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, () => console.log("test server on", port));
