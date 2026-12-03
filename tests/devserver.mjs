// Local test server: serves public/ and runs worker/index.js for /api/… against a SQLite file that stands in for Cloudflare D1.
// node tests/devserver.mjs [port] [dbfile]   (test sign-in: Authorization "Bearer test:<user>")
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker/index.js";

const port = +(process.argv[2] || 8787), dbFile = process.argv[3] || ":memory:";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../public");
const sql = new DatabaseSync(dbFile);
const stmt = (q, args = []) => ({
  bind: (...a) => stmt(q, a),
  all: async () => ({results: sql.prepare(q).all(...args)}),
  first: async () => sql.prepare(q).get(...args) ?? null,
  run: async () => { sql.prepare(q).run(...args); return {success: true}; },
});
const DB = {prepare: q => stmt(q), batch: async list => { sql.exec("BEGIN"); try { for(const s of list) await s.run(); sql.exec("COMMIT"); } catch(e){ sql.exec("ROLLBACK"); throw e; } return []; }};
const types = {".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json", ".json": "application/json"};
const ASSETS = {fetch: async req => { let p = decodeURIComponent(new URL(req.url).pathname); if(p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if(!f.startsWith(root) || !fs.existsSync(f)) return new Response("Not found", {status: 404});
  return new Response(fs.readFileSync(f), {headers: {"content-type": types[path.extname(f)] || "application/octet-stream"}}); }};
const env = {DB, ASSETS, CLERK_PK: "", TEST_AUTH: "yes-local-tests-only", OFFLINE: false};

http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const url = `http://localhost:${port}${req.url}`;
  if(env.OFFLINE && req.url.startsWith("/api/")){ res.writeHead(503); res.end(); return; }
  if(req.url === "/__offline" || req.url === "/__online"){ env.OFFLINE = req.url === "/__offline"; res.end("ok"); return; }
  const r = new Request(url, {method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks)});
  const out = new URL(url).pathname.startsWith("/api/") ? await worker.fetch(r, env) : await ASSETS.fetch(r);
  res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, () => console.log("test server on", port));
