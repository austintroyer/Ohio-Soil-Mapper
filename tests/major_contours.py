# Soil map preview: Contours — All / Major only (user, 2026-12-04). Major only leaves out the in-between lines on the preview and the saved
# map, the legend says 10' contour (at a 2 ft interval), and the choice is remembered. Tablet both ways + phone.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.getElementById('tbMap').click()"); await pg.wait_for_timeout(800)
      await pg.evaluate("document.getElementById('pvCont').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200)
      opts = await pg.evaluate("[...document.getElementById('pvCont').options].map(o=>o.textContent)")
      check(await pg.evaluate(f"({VIS})(document.getElementById('pvCont'))") and opts == ["All — every 2 ft", "Major only — every 10 ft"], f"{tag}: Contours choice shows in the soil map box ({opts})")
      fr = "pvFrame()"
      check(await pg.evaluate(f"legendEntries(true, {fr}).find(e=>e.cls==='contour').name") == "2' contour", f"{tag}: All: legend says 2' contour")
      await pg.select_option("#pvCont", "major"); await pg.wait_for_timeout(300)
      check(await pg.evaluate(f"legendEntries(true, {fr}).find(e=>e.cls==='contour').name") == "10' contour", f"{tag}: Major only: legend says 10' contour")
      check(errs == [], f"{tag}: no errors {errs}")
      await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.getElementById('tbMap').click()"); await pg.wait_for_timeout(500)
      check(await pg.input_value("#pvCont") == "major", f"{tag}: the choice is remembered")
      await pg.evaluate("document.getElementById('L_contours').click()"); await pg.wait_for_timeout(200)
      check(not await pg.evaluate("!!document.getElementById('pvContW').getClientRects().length"), f"{tag}: hidden when contours are off")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
