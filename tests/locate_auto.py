import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("computer", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob, geolocation={"latitude":40.8, "longitude":-81.9, "accuracy":5}, permissions=["geolocation"])
      pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(1200)
      vis = lambda sel: pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');return !!e && !!e.offsetParent}})()")
      print(tag, "| round test-hole button exists:", await pg.evaluate("!!document.getElementById('gpsHole')"), "| location button shown:", await vis("#locate"),
            "| location on by itself:", await pg.evaluate("__osm.locating && !!__osm.me"), "| my dot at:", await pg.evaluate("__osm.me && [__osm.me.lat, __osm.me.lon]"))
      tap = (lambda s: pg.tap(s)) if mob else (lambda s: pg.click(s))
      await tap('#topBar [data-mode="evaluate"]' if mob else '#modeBar [data-mode="evaluate"]'); await pg.wait_for_timeout(150)
      await tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); print(tag, "| Test hole button -> hole at:", await pg.evaluate("(()=>{const it=__osm.items[0];return it.label})()"), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
