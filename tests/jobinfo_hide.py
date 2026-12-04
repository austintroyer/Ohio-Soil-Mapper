# Job info (user, 2026-12-04): the map shows no test holes, pins or drawings, and they can't be touched there; they come back in the other stages.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
PIX = "((x,y)=>{const c=document.querySelector('canvas#map')||[...document.querySelectorAll('canvas')].sort((a,b)=>b.width*b.height-a.width*a.height)[0];const k=c.width/c.getBoundingClientRect().width;const d=c.getContext('2d').getImageData(Math.round(x*k),Math.round(y*k),1,1).data;return [d[0],d[1],d[2]]})"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H, touch in [("tablet", 1180, 820, True), ("phone", 390, 844, True), ("computer", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("map"); await pg.wait_for_timeout(400); await pg.evaluate("__osm.view = {cx: -9112346, cy: 4848475, z: 19}"); await pg.wait_for_timeout(300)
      x, y = (W*0.55 if not touch else W*0.78 if W >= 820 else W/2), H*0.62
      await pg.evaluate("document.getElementById('tbObs').click()"); await pg.wait_for_selector("#obsPick:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Tile outlet').click()"); await pg.wait_for_timeout(250)
      await (pg.touchscreen.tap(x, y) if touch else pg.mouse.click(x, y)); await pg.wait_for_timeout(500)
      await pg.evaluate("__osm.selId = null"); await pg.mouse.move(5, 5)
      await mode("job"); await pg.wait_for_timeout(200); await pg.evaluate("document.getElementById('jobDlg').hidden = true; window.ppPhone=false"); await pg.evaluate("__osm.view = {...__osm.view}"); await pg.wait_for_timeout(500)
      hid = await pg.evaluate(PIX + f"({x},{y})")
      await mode("map"); await pg.wait_for_timeout(600)
      shown = await pg.evaluate(PIX + f"({x},{y})")
      print(" ", tag, "pixel at the pin — Job info:", hid, "| Create Map:", shown)
      check(shown != hid and shown[2] > 150, f"{tag}: the pin shows in Create Map and is gone in Job info")
      await mode("job"); await pg.wait_for_timeout(300)
      await (pg.touchscreen.tap(x, y) if touch else pg.mouse.click(x, y)); await pg.wait_for_timeout(400)
      check(await pg.evaluate("__osm.selId") in (None, 0) and await pg.is_hidden("#holePop"), f"{tag}: tapping where it was does nothing in Job info")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
