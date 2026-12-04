import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag,w,h,mob in [("phone",390,844,True),("desktop",1400,900,False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(700)
      click = (lambda s: pg.tap(s)) if mob else (lambda s: pg.click(s))
      print(tag, "| opens on Jobs page:", await pg.is_visible("#jobsPage"), "|", (await pg.inner_text("#jobsBody")).strip()[:50])
      await pg.screenshot(path=f"/home/claude/shots/jobs_page_empty_{tag}.png")
      for client, addr in [("Smith Family", "12 Oak Rd"), ("Jones Farm", "88 Mill St"), ("Brown Lot", "5 Pine Ave")]:
        await click("#jobsNew"); await pg.wait_for_selector("#jnDlg:not([hidden])"); await pg.fill("#jnIn", client); await click("#jnGo"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await pg.wait_for_selector("#jobDlg:not([hidden])")
        await pg.fill('#jobBody [data-j="client"]', client); await pg.evaluate("v => { __osm.meta.name = v }", client); await pg.fill('#jobBody [data-j="address"]', addr); await click("#jobDone"); await pg.wait_for_timeout(700)
        await click("#topJobs" if mob else "#brandJobs"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(200)
      names = lambda: pg.evaluate("[...document.querySelectorAll('#jobsBody .jobcard b')].map(b=>b.textContent)")
      print(tag, "| list:", await names())
      await pg.fill("#jobsQ", "mill"); await pg.wait_for_timeout(100); print(tag, "| search 'mill':", await names())
      await pg.fill("#jobsQ", "smith"); await pg.wait_for_timeout(100); print(tag, "| search 'smith':", await names())
      await pg.fill("#jobsQ", ""); await pg.wait_for_timeout(100)
      await pg.evaluate("[...document.querySelectorAll('.jobcard')].find(c=>c.innerText.includes('Jones Farm')).querySelector('[data-jm]').click()"); await pg.wait_for_timeout(200); await pg.click('#jobMenu [data-a="dup"]')
      await pg.wait_for_timeout(500); print(tag, "| after duplicate:", await names(), "|", await pg.inner_text("#jobsMsg"))
      await pg.evaluate("[...document.querySelectorAll('.jobcard')].find(c=>c.innerText.includes('Brown Lot')).querySelector('[data-jm]').click()"); await pg.wait_for_timeout(200)
      await pg.click('#jobMenu [data-a="del"]'); await pg.wait_for_timeout(300); await pg.click('#jobDelDlg [data-a="yes"]'); await pg.wait_for_timeout(500)
      print(tag, "| after deleting Brown Lot:", await names())
      await pg.screenshot(path=f"/home/claude/shots/jobs_page_{tag}.png")
      await pg.evaluate("[...document.querySelectorAll('.jobcard')].find(c=>c.innerText.includes('Jones Farm (copy)')).click()"); await pg.wait_for_timeout(500)
      print(tag, "| open the copy -> page hidden:", not await pg.is_visible("#jobsPage"), "| open job:", await pg.evaluate("__osm.meta.client"), "| address:", await pg.evaluate("__osm.meta.address"))
      await pg.reload(); await pg.wait_for_timeout(700)
      print(tag, "| reopen app -> Jobs page with current first:", await pg.is_visible("#jobsPage"), (await names())[:1], errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
