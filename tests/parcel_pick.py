# New job → name → find the parcel(s) (search + tap a neighbour) → Use parcels fills the Job info → Start evaluating → Evaluate
import asyncio, json, math, urllib.parse
from playwright.async_api import async_playwright
R = 6378137.0
def merc(lon, lat): return [math.radians(lon)*R, math.log(math.tan(math.pi/4 + math.radians(lat)/2))*R]
X0, Y0 = merc(-81.935, 40.805); S = 120.0
def sq(x, y): return [[x, y], [x+S, y], [x+S, y+S], [x, y+S], [x, y]]
P = {101: ({"OBJECTID":101,"County":"WAYNE","LocalParcelID":"12-34567.000","SitusAddressAll":"817  SYLVAN SHORES DR  WOOSTER 44691","LandArea":5.2}, sq(X0, Y0)),
     102: ({"OBJECTID":102,"County":"WAYNE","LocalParcelID":"12-34568.000","SitusAddressAll":"  ","LandArea":3.1}, sq(X0+S, Y0))}
HDR = {"Access-Control-Allow-Origin":"*"}
async def q(route):
  u = route.request.url; d = dict(urllib.parse.parse_qsl(route.request.post_data or "")) or dict(urllib.parse.parse_qsl(urllib.parse.urlparse(u).query))
  body = {"features": []}
  if "Pacels" in u:
    if "objectIds" in d: body = {"features": [{"attributes": P[int(i)][0], "geometry": {"rings": [P[int(i)][1]]}} for i in d["objectIds"].split(",") if int(i) in P]}
    elif "geometry" in d and "esriGeometryEnvelope" in d.get("geometryType", ""): body = {"features": [{"attributes": a, "geometry": {"rings": [r]}} for a, r in P.values()]}
    elif "where" in d and "SYLVAN" in d["where"].upper(): body = {"features": [{"attributes": P[101][0]}]}
  elif "Township" in u: body = {"features": [{"attributes": {"twp_name": "WOOSTER"}}]}
  await route.fulfill(body=json.dumps(body), content_type="application/json", headers=HDR)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("desktop", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=mob, has_touch=mob); await ctx.route("**/query*", q)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-county','Wayne'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(700)
      click = (lambda s: pg.tap(s)) if mob else (lambda s: pg.click(s))
      await click("#jobsNew"); await pg.wait_for_selector("#jnDlg:not([hidden])"); await pg.fill("#jnIn", "Test job"); await click("#jnGo"); await pg.wait_for_timeout(500)
      if mob: await click("#jobEdit"); await pg.wait_for_timeout(400)   # phone: Find parcel shows the map
      print(tag, "| parcel note:", await pg.is_visible("#ppBar"), "| search open:", await pg.is_visible("#q"), "| county:", await pg.input_value("#county"), "| tool:", await pg.evaluate("__osm.tool"), "| note:", await pg.inner_text("#ppMsg"))
      await pg.screenshot(path=f"/home/claude/shots/pp1_{tag}.png")
      await pg.fill("#q", "817 sylvan"); await pg.press("#q", "Enter"); await pg.wait_for_timeout(1500)
      print(tag, "| after search: parcels picked:", await pg.evaluate("[...__osm.selected.values()].map(f=>f.a.LocalParcelID)"), "| search closed:", not await pg.is_visible("#q"), "| note still up:", await pg.is_visible("#ppBar"), "| tool:", await pg.evaluate("__osm.tool"))
      await pg.evaluate(f"__osm.view = {{cx:{X0+1.5*S}, cy:{Y0+S/2}, z:18}}"); await pg.wait_for_timeout(1500)
      box = await pg.evaluate("(()=>{const r=document.getElementById('map').getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2]})()")
      if mob: await pg.touchscreen.tap(*box); await pg.wait_for_timeout(120); await pg.touchscreen.tap(*box)   # double-tap picks (user)
      else: await pg.mouse.dblclick(*box)
      await pg.wait_for_timeout(500)
      print(tag, "| after tapping the neighbour:", await pg.evaluate("[...__osm.selected.values()].map(f=>f.a.LocalParcelID)"))
      await pg.screenshot(path=f"/home/claude/shots/pp2_{tag}.png")
      if mob: await click("#ppSel")
      await pg.wait_for_selector("#jobDlg:not([hidden])"); await pg.wait_for_timeout(300)
      vals = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#jobBody [data-j]')].map(e=>[e.dataset.j, e.value + (e.classList.contains('sug') ? ' (orange)' : '')]))")
      print(tag, "| Job info:", vals, "| button:", await pg.inner_text("#jobDone"), "| msg:", await pg.evaluate("(document.querySelector('#jobBody .jobmsg')||{}).textContent"))
      await pg.screenshot(path=f"/home/claude/shots/pp3_{tag}.png")
      await pg.fill('#jobBody [data-j="client"]', "Pat Doe"); await click("#jobDone"); await pg.wait_for_timeout(400)
      print(tag, "| after Start evaluating: mode:", await pg.evaluate("__osm.meta.mode"), "| Add test hole showing:", await pg.is_visible("#evHole"), "| note gone:", not await pg.is_visible("#ppBar"), "| tool:", await pg.evaluate("__osm.tool"))
      # a test hole's own parcel must not replace the picked parcels
      await pg.evaluate("__osm.meta._pf && console.log('pf')")
      print(tag, "| parcel # kept as:", await pg.evaluate("__osm.meta.parcel"), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
