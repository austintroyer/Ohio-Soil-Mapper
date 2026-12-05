# needs: node tests/devserver.mjs 8787 <fresh db>
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8787/"
async def device(b, user):
  ctx = await b.new_context(viewport={"width":1400,"height":900}, accept_downloads=True); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-testuser','{user}')"); await pg.reload(); await pg.wait_for_timeout(800)
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); return pg, errs
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    A, ea = await device(b, "mapuser"); B, eb = await device(b, "mapuser")
    await A.evaluate("document.getElementById('jobsNew').click(); document.getElementById('jnGo').click()"); await A.wait_for_timeout(300); await A.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await A.wait_for_selector("#jobDlg:not([hidden])")
    await A.fill('#jobBody [data-j="client"]', "Map Test"); await A.evaluate("v => { __osm.meta.name = v }", "Map Test"); await A.click("#jobDone"); await A.wait_for_timeout(150)
    await A.click("#evHole"); await A.wait_for_selector("#hnDlg:not([hidden])"); await A.click("#hnAdd"); await A.wait_for_selector("#logDlg:not([hidden])"); await A.click("#logClose"); await A.wait_for_timeout(300)
    await A.click('#modeBar [data-mode="map"]'); await A.wait_for_timeout(200); await A.click("#tbMap"); await A.wait_for_timeout(800); await A.click("#pvRep")
    for _ in range(60):
      await A.wait_for_timeout(500); m = await A.inner_text("#pvMsg")
      if "added to" in m or "Couldn" in m: break
    print("A:", m[:40]); await A.keyboard.press("Escape"); await A.wait_for_timeout(2500)
    await A.evaluate("__osm.syncNow()")
    recA = [r for r in await A.evaluate("__osm.jobsAll()") if r["name"] == "Map Test"][0]
    print("A map backed up:", not recA.get("mapDirty"), "| map time:", recA.get("mapAt"))
    await B.evaluate("__osm.syncNow()")
    recB = [r for r in await B.evaluate("__osm.jobsAll()") if r["name"] == "Map Test"][0]
    print("B got the job, map time:", recB.get("mapAt"))
    await B.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await B.wait_for_timeout(200)
    await B.evaluate("[...document.querySelectorAll('#jobsBody .jobrow')].find(r=>r.innerText.includes('Map Test')).click()"); await B.wait_for_timeout(500)
    await B.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');h.field=h.field||{};h.field.hz=[{hz:'Ap',top:'0',bot:'9',matrix:'10YR 4/3',conc:'',depl:'',tex:'sil',clay:'20',frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]}];h.field.lim={};})()")
    async with B.expect_download(timeout=20000) as d:
      B.once("dialog", lambda dl: asyncio.ensure_future(dl.dismiss()))   # "no map saved" question would mean it failed
      await B.evaluate("document.querySelector('#fileMenu [data-act=report]').click()")   # the ⋯ menu is hidden now; its Full report still works
    path = "/home/claude/shots/report_from_B.pdf"; dl = await d.value; await dl.save_as(path)
    raw = open(path, "rb").read()
    print("B's full report:", dl.suggested_filename, "| pages:", raw.count(b"/Type /Page ") , "| has the map picture:", b"/Subtype /Image" in raw, "| errors", ea, eb)
    await b.close()
asyncio.run(main())
