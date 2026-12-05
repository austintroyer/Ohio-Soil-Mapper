# Search box: All Ohio by default; address (911 address points → parcel at the point), owner name (ODNR → matched parcel), parcel # without a county. Services mocked.
import asyncio, json, math, urllib.parse
from playwright.async_api import async_playwright
R = 6378137.0
def merc(lon, lat): return [math.radians(lon)*R, math.log(math.tan(math.pi/4 + math.radians(lat)/2))*R]
LON, LAT = -81.935, 40.805; X0, Y0 = merc(LON, LAT); S = 120.0
def sq(x, y): return [[x, y], [x+S, y], [x+S, y+S], [x, y+S], [x, y]]
OG = {101: {"OBJECTID":101,"County":"Wayne","LocalParcelID":"04-00191.000","SitusAddressAll":"18488  SHIFFERLY RD  NORTH LAWRENCE 44666","LandArea":5.2}}
HDR = {"Access-Control-Allow-Origin":"*"}; seen = []
async def q(route):
  u = route.request.url; d = dict(urllib.parse.parse_qsl(route.request.post_data or "")); w = d.get("where", ""); body = {"features": []}
  if "Pacels" in u:
    if "objectIds" in d: body = {"features": [{"attributes": OG[101], "geometry": {"rings": [sq(X0 - S/2, Y0 - S/2)]}}]}
    elif d.get("geometryType") == "esriGeometryPoint": body = {"features": [{"attributes": OG[101]}]}
    elif "04-00191.000" in w: body = {"features": [{"attributes": OG[101]}]}
    elif "envelope" in d.get("geometryType", "").lower(): body = {"features": [{"attributes": OG[101], "geometry": {"rings": [sq(X0 - S/2, Y0 - S/2)]}}]}
  elif "LBRS_Address" in u:
    seen.append("lbrs:" + w)
    if "18488" in w: body = {"features": [{"attributes": {"addr_num":18488,"str_pre":" ","str_name":"SHIFFERLY","str_type":"RD","unit_num":" ","usps_city":"NORTH LAWRENCE","zip":"44666"}, "geometry": {"x": LON, "y": LAT}}]}
  elif "odnr_landbase" in u:
    seen.append("odnr:" + w)
    if "TROYER STEVEN" in w and "OWNER1" in w: body = {"features": [{"attributes": {"OBJECTID":9,"OWNER1":"TROYER STEVEN D & KIMBERLY L","OWNER2":None,"PIN":"04-00191.000","COUNTY":"Wayne","ASSR_ACRES":3.57,"CurrentTo":1690502400000}}]}
    if "PIN" in w and "04-00191" in w: body = {"features": [{"attributes": {"OBJECTID":9,"OWNER1":"TROYER STEVEN D","PIN":"04-00191.000","COUNTY":"Wayne","ASSR_ACRES":3.57,"CurrentTo":1690502400000}}, {"attributes": {"OBJECTID":10,"OWNER1":"DEFELICE PAUL","PIN":"04-00191.000","COUNTY":"Belmont","ASSR_ACRES":1,"CurrentTo":1690502400000}}]}
  await route.fulfill(body=json.dumps(body), content_type="application/json", headers=HDR)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("desktop", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=mob, has_touch=mob); await ctx.route("**/query*", q)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(700)
      await pg.evaluate("setMode('job')"); await pg.wait_for_timeout(400); await pg.evaluate("innerWidth < 820 && document.getElementById('jobEdit') && document.getElementById('jobEdit').click()"); await pg.wait_for_timeout(400)   # the parcel search lives in Job info now (not in Evaluate / Create Map)
      sel = lambda: pg.evaluate("[...__osm.selected.values()].map(f=>f.a.LocalParcelID)")
      async def find(text):
        await pg.evaluate("__osm.selected.clear()"); await pg.evaluate("document.body.classList.contains('searching') || document.getElementById('searchBtn').click()")
        await pg.fill("#q", text); await pg.press("#q", "Enter"); await pg.wait_for_timeout(1500)
        return await pg.evaluate("[...document.querySelectorAll('#results li')].map(l=>l.innerText.replace(/\\n/g,' | '))"), await pg.inner_text("#status")
      print(tag, "| county box:", await pg.evaluate("document.getElementById('county').selectedOptions[0].text"), "| hint:", await pg.get_attribute("#q", "placeholder"))
      r, st = await find("18488 Shifferly Rd"); print(tag, "| address ->", st, "| picked:", await sel())
      r, st = await find("Steven Troyer"); print(tag, "| owner ->", st, r, "| picked:", await sel())
      r, st = await find("04-00191"); print(tag, "| parcel # (All Ohio) ->", st, r)
      await pg.evaluate("document.querySelector('#results li button').click()"); await pg.wait_for_timeout(800); print(tag, "| tap first -> picked:", await sel())
      await pg.screenshot(path=f"/home/claude/shots/ss_{tag}.png")
      print(tag, "| queries sent:", [s[:70] for s in seen[-4:]], errs); seen.clear()
      await ctx.close()
    await b.close()
asyncio.run(main())
