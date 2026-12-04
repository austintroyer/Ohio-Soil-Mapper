# Contours ask our server for elevation squares first (/api/dem/<dz>/<tx>/<ty>, worker/dem.js), and fall back to USGS if that fails.
import asyncio, io, numpy as np
from PIL import Image
from playwright.async_api import async_playwright
def tif():
  y, x = np.mgrid[0:397, 0:397]; a = (300.0 + 0.05*x + 0.02*y).astype("float32")   # a gentle slope, metres
  b = io.BytesIO(); Image.fromarray(a, mode="F").save(b, format="TIFF"); return b.getvalue()
T = tif(); hits = {"dem": 0, "usgs": 0}; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for mode in ["ours", "fallback"]:
      ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True)
      async def dem(route):
        hits["dem"] += 1
        if mode == "ours": await route.fulfill(body=T, content_type="image/tiff")
        else: await route.fulfill(status=502, body="no")
      async def usgs(route): hits["usgs"] += 1; await route.fulfill(body=T, content_type="image/tiff")
      await ctx.route("**/api/dem/**", dem); await ctx.route("**/3DEPElevation/**", usgs)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(800)
      hits["dem"] = hits["usgs"] = 0
      await pg.evaluate("(()=>{const c=document.getElementById('L_contours'); if(!c.checked){c.checked=true;c.dispatchEvent(new Event('change'))}})()")
      await pg.evaluate("__osm.view = {cx:-9120900, cy:4985600, z:18}"); await pg.wait_for_timeout(3500)
      print(" ", mode, hits, errs)
      if mode == "ours": check(hits["dem"] > 0 and hits["usgs"] == 0, "contours load from our server's elevation squares (no USGS calls)")
      else: check(hits["dem"] > 0 and hits["usgs"] > 0, "when our server can't answer, the app falls back to USGS")
      check(not errs, f"{mode}: no errors")
      await ctx.close()
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
