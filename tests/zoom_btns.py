# Tablets: + / − zoom buttons under Layers and Fit (user, 2026-12-04); not on phones or computers. Visible and on top in every mode.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();if(r.bottom>innerHeight||r.right>innerWidth)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H, touch in [("tablet", 1180, 820, True), ("tablet upright", 820, 1180, True), ("small tablet", 768, 1024, True), ("phone", 390, 844, True), ("computer", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      want = tag.endswith("tablet") or tag == "tablet upright"
      for mode in ["evaluate", "map"]:
        await pg.evaluate(f"document.querySelector('[data-mode=\"{mode}\"]')?.click()"); await pg.wait_for_timeout(300)
        v = [await pg.evaluate(f"({VIS})(document.getElementById('{i}'))") for i in ("zoomIn", "zoomOut")]
        check(v == [want, want], f"{tag} {mode}: + / − {'shown and on top' if want else 'not shown'} ({v})")
        if want:
          order = await pg.evaluate("['layersBtn','fitAll','zoomIn','zoomOut'].map(i=>Math.round(document.getElementById(i).getBoundingClientRect().top))")
          check(order[0] < order[1] < order[2] < order[3], f"{tag} {mode}: below Layers and Fit ({order})")
          await pg.screenshot(path=f"/home/claude/shots/zoom_{tag.replace(' ', '_')}_{mode}.png")
      if want:
        z0 = await pg.evaluate("__osm.view ? __osm.view.z : null")
        await pg.tap("#zoomIn"); await pg.wait_for_timeout(200); z1 = await pg.evaluate("__osm.view ? __osm.view.z : null")
        await pg.tap("#zoomOut"); await pg.tap("#zoomOut"); await pg.wait_for_timeout(200); z2 = await pg.evaluate("__osm.view ? __osm.view.z : null")
        check(z0 is not None and abs(z1 - z0 - 1) < 1e-6 and abs(z2 - z0 + 1) < 1e-6, f"{tag}: + zooms in one step, − out ({z0}, {z1}, {z2})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
