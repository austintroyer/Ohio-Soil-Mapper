# A new profile's line / area styles are Soil delineation, Swale and Stream (user, 2026-12-04); someone with saved styles keeps theirs.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
    lib = await pg.evaluate("__osm.LIB.filter(s=>s.group==='line').map(s=>[s.name,s.color,s.width,s.dash,s.fill,s.legend])")
    check(lib == [["Soil delineation", "#ff3b30", 2.5, "solid", "none", "Soil delineation"], ["Swale", "#1c1c1e", 2.5, "flow", "none", "Swale"], ["Stream", "#0a84ff", 3.8, "flow", "none", "Stream"]], f"new profile: the three styles ({lib})")
    await pg.evaluate("openSettings('styles')"); await pg.wait_for_timeout(400)
    txt = await pg.inner_text("#profBody")
    check(all(n in txt for n in ["Soil delineation", "Swale", "Stream"]) and "directional" in txt, "Settings → Styles lists them")
    await pg.evaluate("localStorage.setItem('osm1-styles', JSON.stringify([{id:'x1',group:'line',name:'My own',color:'#000000',width:2,dash:'solid',fill:'none',alpha:.2,legend:''}]))"); await pg.reload(); await pg.wait_for_timeout(800)
    check(await pg.evaluate("__osm.LIB.filter(s=>s.group==='line').map(s=>s.name)") == ["My own"], "someone with saved styles keeps theirs")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
