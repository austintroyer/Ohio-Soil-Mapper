import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(600)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(100)
    async def newjob(client, holes):
      await pg.evaluate("document.getElementById('jobsNew').click(); document.getElementById('jnGo').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await pg.wait_for_selector("#jobDlg:not([hidden])")
      await pg.fill('#jobBody [data-j="client"]', client); await pg.evaluate("v => { __osm.meta.name = v }", client); await pg.fill('#jobBody [data-j="address"]', client.split()[0] + " Rd"); await pg.tap("#jobDone"); await pg.wait_for_timeout(200)
      for _ in range(holes):
        await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose"); await pg.wait_for_timeout(150)
      await pg.wait_for_timeout(700)
    await newjob("Smith Family", 2); await newjob("Jones Farm", 1); await newjob("Brown Lot", 3)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(200)
    rows = await pg.evaluate("[...document.querySelectorAll('#jobsBody .jobrow')].map(r=>r.innerText.replace(/\\n/g,' | '))")
    print("job list:"); [print("  ", r) for r in rows]
    await pg.screenshot(path="/home/claude/shots/jobs_list.png")
    await pg.tap('#jobsBody [data-jo]:not([disabled]) >> nth=1'); await pg.wait_for_timeout(400)
    print("opened:", await pg.evaluate("__osm.meta.client"), "| holes:", await pg.evaluate("__osm.items.filter(i=>i.type==='pin').map(i=>i.label)"))
    await pg.reload(); await pg.wait_for_timeout(700)
    print("after reload still open:", await pg.evaluate("__osm.meta.client"))
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(150)
    await pg.tap('#jobsBody .jobrow.cur [data-jm]'); await pg.wait_for_timeout(200); await pg.tap('#jobMenu [data-a="del"]'); await pg.wait_for_timeout(300); await pg.tap('#jobDelDlg [data-a="yes"]'); await pg.wait_for_timeout(500)
    rows = await pg.evaluate("[...document.querySelectorAll('#jobsBody .jobrow b')].map(r=>r.textContent)")
    print("after deleting the open job -> list:", rows, "| open job now blank:", await pg.evaluate("!__osm.meta.client && !__osm.items.length"), errs)
    await b.close()
asyncio.run(main())
