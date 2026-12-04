# The blue location dot shows from the start in every stage on phones and tablets (user, 2026-12-04: Create Map didn't show it).
import asyncio, math
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
R = 6378137.0; LAT, LON = 40.8051, -81.9352
MX, MY = math.radians(LON)*R, math.log(math.tan(math.pi/4 + math.radians(LAT)/2))*R
PIX = "((x,y)=>{const c=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width*b.height-a.width*a.height)[0];const k=c.width/c.getBoundingClientRect().width;const d=c.getContext('2d').getImageData(Math.round(x*k),Math.round(y*k),1,1).data;return [d[0],d[1],d[2]]})"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True, geolocation={"latitude": LAT, "longitude": LON, "accuracy": 3}, permissions=["geolocation"])
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(1500)
      for m in ["map", "evaluate", "map"]:
        await pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
        cx = (W + 424)/2 if W >= 820 else W/2
        # put the dot in the middle of the map area (just pan; the dot itself comes from the GPS)
        await pg.evaluate(f"(()=>{{const r=__osm.view;const res=156543.03392804097/Math.pow(2,r.z);__osm.view={{...r,cx:{MX}-({cx}-innerWidth/2)*res,cy:{MY}+(innerHeight*0.55-innerHeight/2)*res}}}})()"); await pg.wait_for_timeout(700)
        c = await pg.evaluate(PIX + f"({cx},{H*0.55})")
        check(c[2] > 180 and c[0] < 90, f"{tag}: the blue dot shows in {'Create Map' if m == 'map' else 'Evaluate'} ({c})")
        if m == "map": await pg.screenshot(path=f"/tmp/shots/locdot_{tag.replace(' ','_')}.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
