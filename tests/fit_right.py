# Computers: Fit (and the first view) leaves out the job details panel on the right, so nothing lands behind it (user, 2026-12-04);
# tablets unchanged. Map legend: TP holes → "Test pit locations", TB → "Test boring locations", TH → "Test hole locations".
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(x,y)=>{const t=document.elementFromPoint(x,y);return !!t&&(t.id==='cv'||t.id==='map'||!!t.closest('#map'))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H, touch in [("computer", 1400, 900, False), ("computer small", 1100, 800, False), ("tablet", 1180, 820, True)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')" + ("; localStorage.setItem('osm1-layout','field')" if touch else "")); await pg.reload(); await pg.wait_for_timeout(800)
      await pg.evaluate("setMode('map')"); await pg.wait_for_timeout(400)
      await pg.evaluate("""(()=>{const c=__osm.toMerc(-81.95,40.79);const s=__osm.snap();__osm.addPin([c[0]-200,c[1]],'TP 1','hole');__osm.addPin([c[0]+200,c[1]+50],'TP 2','hole');__osm.addPin([c[0]+210,c[1]-40],'TB 3','hole');__osm.addPin([c[0],c[1]+90],'TH 4','hole');__osm.commit(s);__osm.fitItems();})()"""); await pg.wait_for_timeout(500)
      pts = await pg.evaluate("__osm.items.map(i=>__osm.scr(i.pts[0][0],i.pts[0][1]))")
      vis = [await pg.evaluate(f"({VIS})({x},{y})") for x, y in pts]
      cr = await pg.evaluate("mapCoverRight()")
      print("  ", tag, "right panel covers", round(cr), "px; points", [[round(v) for v in q] for q in pts])
      check(all(vis), f"{tag}: after Fit every point shows on the open map ({vis})")
      leg = await pg.evaluate("legendEntries(false, null).map(e=>e.name)")
      check("Test pit locations" in leg and "Test boring locations" in leg and "Test hole locations" in leg, f"{tag}: legend follows the names ({leg})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
