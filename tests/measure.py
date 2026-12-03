import asyncio, math
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag,w,h,mob in [("phone",390,844,True),("desktop",1400,900,False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
      vis = lambda sel: pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');return !!e && !!e.offsetParent}})()")
      shown_map = await vis("#measBtn")
      await (pg.tap if mob else pg.click)('#topBar [data-mode="evaluate"]' if mob else '#modeBar [data-mode="evaluate"]'); await pg.wait_for_timeout(200)
      await pg.evaluate("__osm.view = {cx: -9112346, cy: 4848475, z: 19}"); await pg.wait_for_timeout(200)
      # a test hole in the way: tapping it while measuring must not open its box
      await pg.evaluate("(()=>{const it=__osm.addPin([-9112346, 4848475],'TH 1','hole');})()")
      shown_eval = await vis("#measBtn")
      await (pg.tap if mob else pg.click)("#measBtn"); await pg.wait_for_timeout(100)
      cx, cy = w/2, h/2
      await pg.mouse.click(cx, cy); await pg.wait_for_timeout(100); await pg.mouse.click(cx + 150, cy); await pg.wait_for_timeout(200)
      st = await pg.evaluate("(()=>{const v=__osm.view;return {z:v.z,cy:v.cy}})()")
      r = 2*math.pi*6378137/256/2**st["z"]; lat = math.degrees(2*math.atan(math.exp(st["cy"]/6378137)) - math.pi/2)
      expect = 150*r*math.cos(math.radians(lat))/0.3048
      await pg.screenshot(path=f"/home/claude/shots/measure_{tag}.png")
      note = await pg.evaluate("[...document.querySelectorAll('.mapnote')].map(n=>n.textContent).join(' ')")
      box = await vis("#holePop")
      await pg.mouse.click(cx - 100, cy + 120); await pg.wait_for_timeout(150)
      print(tag, "| button in Map mode:", shown_map, "| in Evaluate:", shown_eval, "|", note.strip()[:40], "| expected ≈", round(expect, 1), "ft | hole box opened:", box,
            "| after next tap -> measuring off:", await pg.evaluate("document.getElementById('measBtn').getAttribute('aria-pressed')"), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
