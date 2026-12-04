/* Elevation squares for contours, cached on our side (user, 2026-12-03 night: "so contours load faster").
   The app draws contours itself from 3DEP lidar elevation squares (contour tiles z13–16, 384 cells + a 6-cell skirt). Asking the
   USGS elevation service directly is slow and often fails, so the app asks us: GET /api/dem/<dz>/<tx>/<ty>. We answer from
   (1) R2 file storage (binding DEM_TILES — only once R2 is switched on for the account; the statewide pre-fill goes there),
   (2) Cloudflare's cache, else (3) fetch the square from USGS once, keep it, and answer. Only squares over Ohio are served. */
const O = 20037508.342789244, N = 384, PAD = 6;
const USGS = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";
const mx = lon => lon * O / 180, my = lat => Math.log(Math.tan((90 + lat) * Math.PI / 360)) * O / Math.PI;
const OH = [mx(-84.9), my(38.35), mx(-80.45), my(42.35)];   // Ohio with a little margin (Lake Erie shore included)
export function demBox(dz, tx, ty){   // exactly what the app asks for (engine.js loadContoursView → fetchDEMgrid)
  const ts = 2*O/2**dz, cell = ts/N, te = [-O + tx*ts, O - (ty+1)*ts, -O + (tx+1)*ts, O - ty*ts];
  const box = [te[0] - PAD*cell, te[1] - PAD*cell, te[2] + PAD*cell, te[3] + PAD*cell];
  const sx = box[2]-box[0], sy = box[3]-box[1], w = Math.round(sx/cell) + 1, h = Math.round(sy/cell) + 1, x0 = box[0], y1 = box[3];
  return {te, w, h, bb: [x0 - cell/2, y1 - (h-0.5)*cell, x0 + (w-0.5)*cell, y1 + cell/2]}; }
export function demParams(d){ return new URLSearchParams({bbox: d.bb.join(","), bboxSR: 102100, imageSR: 102100, size: `${d.w},${d.h}`,
  format: "tiff", pixelType: "F32", noData: "-9999", compression: "LZ77", interpolation: "RSP_BilinearInterpolation", f: "image"}); }
export const demKey = (dz, tx, ty) => `dem/v1/${dz}/${tx}/${ty}.tif`;
const HDR = {"content-type": "image/tiff", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*"};
export async function demRoute(req, env, ctx, path){
  const m = /^\/api\/dem\/(1[3-6])\/(\d{1,6})\/(\d{1,6})$/.exec(path); if(!m || req.method !== "GET") return new Response("Not found", {status: 404});
  const dz = +m[1], tx = +m[2], ty = +m[3], d = demBox(dz, tx, ty), t = d.te;
  if(t[2] < OH[0] || t[0] > OH[2] || t[3] < OH[1] || t[1] > OH[3]) return new Response("Only Ohio", {status: 404});
  const key = demKey(dz, tx, ty);
  if(env.DEM_TILES){ const o = await env.DEM_TILES.get(key); if(o) return new Response(o.body, {headers: {...HDR, "x-dem": "stored"}}); }
  const cache = typeof caches !== "undefined" ? caches.default : null, ck = new Request(new URL("/api/dem/" + key, req.url).toString());
  if(cache){ try { const hit = await cache.match(ck); if(hit) return hit; } catch(e){} }
  let buf = null, why = "";
  for(let k = 0; k < 3 && !buf; k++){   // the USGS service often fails once and works the next time
    try { const r = await fetch(USGS, {method: "POST", body: demParams(d), headers: {"content-type": "application/x-www-form-urlencoded"}});
      if(!r.ok){ why = "answered " + r.status; continue; }
      const b = await r.arrayBuffer(), b0 = new Uint8Array(b, 0, 2);
      if((b0[0] === 0x49 && b0[1] === 0x49) || (b0[0] === 0x4d && b0[1] === 0x4d)) buf = b; else why = "error page";   // not a TIFF
    } catch(e){ why = String(e && e.message || e); } }
  if(!buf) return new Response("Elevation service " + why, {status: 502});
  const res = new Response(buf, {headers: {...HDR, "x-dem": "fetched"}});
  if(env.DEM_TILES) ctx.waitUntil(env.DEM_TILES.put(key, buf, {httpMetadata: {contentType: "image/tiff"}}).catch(() => {}));
  if(cache) ctx.waitUntil(cache.put(ck, res.clone()).catch(() => {}));
  return res; }
