# Road names on village streets (user, 2026-12-04): ODOT's lines for small-town streets are many short pieces (30–60 m), so names
# go along nearly-straight runs of pieces, and a smaller size is used on short blocks. State services are faked.
import asyncio, json, math, urllib.parse
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
R = 6378137.0
def merc(lon, lat): return [math.radians(lon)*R, math.log(math.tan(math.pi/4 + math.radians(lat)/2))*R]
X0, Y0 = merc(-81.866, 40.676)
def wiggly(x, y, n, step, ang, wob):   # n short pieces, nearly straight
  pts = [[x, y]]
  for k in range(n): a = math.radians(ang + (wob if k % 2 else -wob)); x += step*math.cos(a); y += step*math.sin(a); pts.append([round(x, 1), round(y, 1)])
  return pts
ROADS = [("CRAWFORD", "ST", wiggly(X0 - 160, Y0 + 20, 13, 24, 2, 4)),       # 13 pieces ~24 m, never one long straight piece
         ("LAWRENCE", "ST", [[X0 - 40, Y0 - 120], [X0 - 40, Y0 - 71], [X0 - 30, Y0 - 58]]),  # one short block, ~62 m
         ("HENRY", "ST", wiggly(X0 - 200, Y0 - 200, 19, 36, 30, 3))]
HDR = {"Access-Control-Allow-Origin": "*"}
async def q(route):
  u = route.request.url; body = {"features": []}
  if "Road_Inventory" in u and "tims" in u:
    body = {"features": [{"attributes": {"STREET_NAME": n, "STREET_SUFFIX_CD": t}, "geometry": {"paths": [p]}} for n, t, p in ROADS]}
  await route.fulfill(body=json.dumps(body), content_type="application/json", headers=HDR)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      for z in [18, 19]:
        ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); await ctx.route("**/query*", q)
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.add_init_script("window.__txt=new Set();const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.__txt.add(String(t));return f.call(this,t,...a)}")
        await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(800)
        await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
        cx = X0 - (((W - 424)/2 + 424) - W/2)*0 if W < 820 else X0
        await pg.evaluate(f"__osm.view = {{cx: {X0 - 40}, cy: {Y0}, z: {z}}}"); await pg.wait_for_timeout(3500)
        got = await pg.evaluate("[...window.__txt]")
        names = [n for n in ["CRAWFORD ST", "LAWRENCE ST", "HENRY ST"] if n in got]
        print(" ", tag, "zoom", z, "names drawn:", names)
        check("CRAWFORD ST" in names and ("HENRY ST" in names or W < 820), f"{tag} z{z}: streets made of short pieces get their names")
        if z == 19: check("LAWRENCE ST" in names, f"{tag} z{z}: a short block gets its name (smaller)")
        await pg.screenshot(path=f"/tmp/shots/roads_{tag}_{z}.png")
        check(errs == [], f"{tag}: no errors {errs}")
        await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
