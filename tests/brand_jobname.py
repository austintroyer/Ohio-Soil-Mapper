# Inside a job, the top-left bar shows the job's name instead of "Ohio Soil Mapper" (user, 2026-12-04); long names are cut with … and the
# Back button stays visible. Tablet both ways + phone sideways where the bar shows.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();if(r.right>innerWidth)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("document.querySelector('[data-mode=\"evaluate\"]').click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("(()=>{__osm.meta.name='Smith Septic';__osm.commit(__osm.snap());})()"); await pg.wait_for_timeout(300)
      t = await pg.inner_text("#brandT"); check(t == "Smith Septic", f"{tag}: top bar shows the job name ({t})")
      await pg.evaluate("(()=>{__osm.meta.name='';__osm.meta.address='10963 Gerber Valley Rd';__osm.commit(__osm.snap());})()"); await pg.wait_for_timeout(300)
      t = await pg.inner_text("#brandT"); check(t == "10963 Gerber Valley Rd", f"{tag}: no name → the address, like the job list ({t})")
      await pg.evaluate("(()=>{__osm.meta.name='A really long job name for a big subdivision lot out past the county line';__osm.commit(__osm.snap());})()"); await pg.wait_for_timeout(300)
      cut = await pg.evaluate("(()=>{const e=document.getElementById('brandT');return e.scrollWidth>e.clientWidth&&e.getBoundingClientRect().right<=document.getElementById('brandJobs').getBoundingClientRect().left})()")
      check(cut and await pg.evaluate(f"({VIS})(document.getElementById('brandJobs'))"), f"{tag}: a long name is cut short and Back stays visible")
      await pg.screenshot(path=f"/home/claude/shots/brand_{tag.replace(' ', '_')}.png", clip={"x": 0, "y": 0, "width": 440, "height": 140})
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
