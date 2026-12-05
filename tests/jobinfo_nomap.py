# Job info (user, 2026-12-04): the test holes, pins and drawings on the map can't be touched there (no select, no pop-up, no drag);
# picking the job parcel still works (tablet_job.py covers the double-tap).
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H, touch in [("tablet", 1180, 820, True), ("tablet upright", 820, 1180, True), ("phone", 390, 844, True), ("computer", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(600)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(400)
      await pg.evaluate("__osm.view = {cx: -9112346, cy: 4848475, z: 19}"); await pg.wait_for_timeout(300)
      # an observation in the middle of the open map area
      await pg.evaluate("document.getElementById('tbObs').click()"); await pg.wait_for_selector("#obsPick:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Spring').click()"); await pg.wait_for_timeout(250)
      x, y = ((W + (430 if W >= 820 else 0))/2 + 120 if touch else 760), H*0.4   # computers: the open map is between the two side panels
      await (pg.touchscreen.tap(x, y) if touch else pg.mouse.click(x, y)); await pg.wait_for_timeout(400)
      sp = await pg.evaluate("(()=>{const o=__osm.items.find(i=>i.label==='Spring');return o?__osm.scr(o.pts[0][0],o.pts[0][1]):null})()")
      await pg.evaluate("__osm.selId = null"); await pg.wait_for_timeout(100)
      # Job info
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"job\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(600)
      if W < 820 and not await pg.is_hidden("#jobDlg"):   # phones: Job info covers the map; Find parcel shows it
        await pg.evaluate("document.getElementById('jobEdit').click()"); await pg.wait_for_timeout(500)
      on_top = await pg.evaluate(f"(()=>{{const t=document.elementFromPoint({sp[0]},{sp[1]});return t&&t.id==='map'||!!(t&&t.closest&&t.closest('#map'))}})()")
      print(" ", tag, "pin at", [round(v) for v in sp], "map under it:", on_top)
      before = await pg.evaluate("(()=>{const o=__osm.items.find(i=>i.label==='Spring');return JSON.stringify(o.pts)})()")
      await (pg.touchscreen.tap(*sp) if touch else pg.mouse.click(*sp)); await pg.wait_for_timeout(500)
      sel = await pg.evaluate("__osm.selId"); pops = await pg.evaluate("['holePop','pastPop','props','logDlg','obsDlg'].filter(i=>{const e=document.getElementById(i);return e&&!e.hidden&&e.offsetParent})")
      check(sel is None and not pops, f"{tag}: tapping a pin in Job info does nothing (selected {sel}, open {pops})")
      # try to drag it
      await pg.mouse.move(*sp); await pg.mouse.down(); await pg.wait_for_timeout(600)
      for k in range(1, 8): await pg.mouse.move(sp[0] + k*10, sp[1] + k*6); await pg.wait_for_timeout(30)
      await pg.mouse.up(); await pg.wait_for_timeout(300)
      after = await pg.evaluate("(()=>{const o=__osm.items.find(i=>i.label==='Spring');return JSON.stringify(o.pts)})()")
      check(after == before and await pg.evaluate("__osm.selId") is None, f"{tag}: it can't be dragged either")
      # back in Create Map it works again
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(500)
      sp2 = await pg.evaluate("(()=>{const o=__osm.items.find(i=>i.label==='Spring');return __osm.scr(o.pts[0][0],o.pts[0][1])})()")
      await (pg.touchscreen.tap(*sp2) if touch else pg.mouse.click(*sp2)); await pg.wait_for_timeout(500)
      check(await pg.evaluate("__osm.selId") is not None, f"{tag}: in Create Map the same tap picks it")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
