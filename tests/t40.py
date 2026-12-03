import asyncio, json
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1400,"height":900})
    hits = {"lbrs":0,"parcels":0,"other":0}
    async def h(route):
      u = route.request.url
      if "LBRS" in u:
        hits["lbrs"]+=1; body = route.request.post_data or ""
        import urllib.parse; q = dict(urllib.parse.parse_qsl(body)); g = json.loads(q["geometry"])
        x=(g["xmin"]+g["xmax"])/2; y=(g["ymin"]+g["ymax"])/2
        f=[{"attributes":{"objectid":int(abs(x))%100000+i,"str_name":"Test Rd"},"geometry":{"paths":[[[x-500,y+i*30],[x+500,y+i*30]]]}} for i in range(3)]
        await route.fulfill(content_type="application/json", body=json.dumps({"features":f}))
      elif "Pacels" in u or "arcgis" in u or "nationalmap" in u or "dot.state" in u:
        hits["other"]+=1; await route.fulfill(content_type="application/json", body='{"features":[]}')
      else: await route.continue_()
    await ctx.route("**/*", h)
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.evaluate("document.getElementById('L_roads').checked = true")
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:16}; __osm.loadVisible && __osm.loadVisible()"); await pg.wait_for_timeout(2500)
    n1 = hits["lbrs"]; r1 = await pg.evaluate("__osm.store ? __osm.store.roads.size : -1")
    await pg.reload(); await pg.wait_for_timeout(800)
    await pg.evaluate("document.getElementById('L_roads').checked = true")
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:16}; __osm.loadVisible && __osm.loadVisible()"); await pg.wait_for_timeout(2500)
    r2 = await pg.evaluate("__osm.store ? __osm.store.roads.size : -1")
    print("first visit LBRS requests:", n1, "roads:", r1, "| after reload new LBRS requests:", hits["lbrs"]-n1, "roads:", r2)
    print(errs); await b.close()
asyncio.run(main())
