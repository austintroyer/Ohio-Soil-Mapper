# Your past test holes: shown on the map in another job (not on the Soil map), tap for its summary, Open job; layer can be turned off.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("desktop", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(700)
      tap = pg.tap if mob else pg.click; bar = "#topBar" if mob else "#modeBar"
      # job 1 with a logged test hole
      await pg.evaluate("""(()=>{const c=__osm.toMerc(-81.9, 40.8);__osm.view={cx:c[0],cy:c[1],z:18};const b=__osm.snap();const it=__osm.addPin(c,'TH 4','hole');
        it.field={date:'2025-06-02',hz:[{hz:'Ap',top:'0',bot:'8',tex:'sil'},{hz:'Bt',top:'8',bot:'30',tex:'sicl'}],lim:{pswt:{v:'18',set:true}}};
        Object.assign(__osm.meta,{name:'Old Farm Job',county:'Wayne',jobId:'oldjob1'});__osm.commit(b);})()""")
      await pg.wait_for_timeout(700)
      # a new job next door
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await pg.wait_for_selector("#jobsPage:not([hidden])")
      await tap("#jobsNew"); await pg.fill("#jnIn", "New Neighbour Job"); await tap("#jnGo"); await pg.wait_for_timeout(400)
      await tap("#ppBack"); await pg.wait_for_timeout(200); await tap("#jobDone"); await pg.wait_for_timeout(200)
      await tap(f'{bar} [data-mode="evaluate"]'); await pg.wait_for_timeout(200)
      await pg.evaluate("(()=>{const c=__osm.toMerc(-81.9, 40.8);__osm.view={cx:c[0],cy:c[1],z:18};})()"); await pg.wait_for_timeout(900)
      r = await pg.evaluate("(()=>{const r=document.getElementById('map').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
      await pg.screenshot(path=SH+f"nearby_{tag}.png")
      if mob: await pg.touchscreen.tap(r[0], r[1])
      else: await pg.mouse.click(r[0], r[1])
      await pg.wait_for_timeout(300)
      vis = await pg.evaluate("(()=>{const e=document.getElementById('pastPop');if(e.hidden)return null;const q=e.getBoundingClientRect();const t=document.elementFromPoint(q.left+q.width/2,q.top+10);return [e.innerText,e.contains(t)]})()")
      print(" ", tag, vis and vis[0].replace("\n", " | "))
      check(vis and "Old Farm Job" in vis[0] and "PSWT 18" in vis[0] and vis[1], f"{tag}: tapping a past test hole shows its job, horizons and limits (on top)")
      await pg.screenshot(path=SH+f"nearby_pop_{tag}.png")
      pg.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
      await tap("[data-pjob]"); await pg.wait_for_timeout(600)
      check(await pg.evaluate("__osm.meta.name") == "Old Farm Job", f"{tag}: Open job opens it")
      # now the new job's holes are the 'past' ones? none logged -> nothing to tap; map mode shows nothing
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await pg.wait_for_selector("#jobsPage:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('.jobcard')].find(c=>c.innerText.includes('Neighbour')).click()"); await pg.wait_for_timeout(500)
      await tap(f'{bar} [data-mode="map"]'); await pg.wait_for_timeout(300)
      await pg.evaluate("(()=>{const c=__osm.toMerc(-81.9, 40.8);__osm.view={cx:c[0],cy:c[1],z:18};})()"); await pg.wait_for_timeout(500)
      if mob: await pg.touchscreen.tap(r[0], r[1])
      else: await pg.mouse.click(r[0], r[1])
      await pg.wait_for_timeout(300)
      check(await pg.evaluate("document.getElementById('pastPop').hidden"), f"{tag}: not on the Soil map")
      print(" ", tag, "errors", errs)
      if errs: fails.append(tag + " errors")
      await ctx.close()
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
