# The soil map preview first opens centred on the job's pins and drawings, not the subject parcel (user, 2026-12-04); with nothing drawn it
# still centres on the parcel; each job gets its own first fit.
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
    await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
    # a big parcel to the west; the test holes 400 m east of its middle
    await pg.evaluate("""(()=>{const c=__osm.toMerc(-81.95,40.79);const R=[[c[0]-800,c[1]-300],[c[0]+500,c[1]-300],[c[0]+500,c[1]+300],[c[0]-800,c[1]+300],[c[0]-800,c[1]-300]];
      __osm.selected.set('P1',{id:'P1',a:{},rings:[R],bb:[c[0]-800,c[1]-300,c[0]+500,c[1]+300]});
      window.__c=c; __osm.view={cx:c[0],cy:c[1],z:16};})()""")
    await pg.evaluate("document.getElementById('tbMap').click()"); await pg.wait_for_timeout(500)
    pc = await pg.evaluate("(()=>{const c=window.__c;return [Math.round(__osm.PV.c[0]-c[0]),Math.round(__osm.PV.c[1]-c[1])]})()")
    check(abs(pc[0] + 150) < 5 and abs(pc[1]) < 5, f"nothing drawn: centred on the parcel ({pc})")
    await pg.evaluate("document.getElementById('pvClose').click()"); await pg.wait_for_timeout(200)
    await pg.evaluate("(()=>{const c=window.__c;const s=__osm.snap();__osm.addPin([c[0]+400,c[1]+20],'TH 1','hole');__osm.addPin([c[0]+440,c[1]-20],'TH 2','hole');__osm.commit(s);})()")
    await pg.evaluate("__osm.meta.jobId='other'"); await pg.evaluate("document.getElementById('tbMap').click()"); await pg.wait_for_timeout(500)
    pc = await pg.evaluate("(()=>{const c=window.__c;return [Math.round(__osm.PV.c[0]-c[0]),Math.round(__osm.PV.c[1]-c[1])]})()")
    check(abs(pc[0] - 420) < 5 and abs(pc[1]) < 5, f"with test holes: centred on them, not the parcel ({pc})")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
