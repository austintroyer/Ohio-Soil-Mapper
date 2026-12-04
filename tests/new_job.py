import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag,w,h,mob in [("phone",390,844,True),("desktop",1400,900,False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(600)
      click = (lambda s: pg.tap(s)) if mob else (lambda s: pg.click(s))
      await click("#jobsNew"); await pg.wait_for_selector("#jnDlg:not([hidden])"); await pg.wait_for_timeout(150)
      await pg.screenshot(path=f"/home/claude/shots/newjob_{tag}.png")
      await pg.fill("#jnIn", "Smith – 12 Oak Rd"); await click("#jnGo"); await pg.wait_for_timeout(500)
      print(tag, "| Job info with parcel note / Find parcel:", await pg.is_visible("#jobEdit") or await pg.is_visible("#ppMsg"))
      await pg.wait_for_selector("#jobDlg:not([hidden])"); await click("#jobDone"); await pg.wait_for_timeout(300)
      print(tag, "| after Start job: jobs page hidden:", not await pg.is_visible("#jobsPage"), "| mode:", await pg.evaluate("__osm.meta.mode"), "| Add test hole showing:", await pg.is_visible("#evHole"))
      await click("#topJobs" if mob else "#brandJobs"); await pg.wait_for_timeout(300)
      print(tag, "| on the Jobs page:", await pg.evaluate("[...document.querySelectorAll('#jobsBody .jobcard b')].map(b=>b.textContent)"))
      await pg.fill("#jobsQ", "oak"); await pg.wait_for_timeout(100); print(tag, "| search 'oak':", await pg.evaluate("document.querySelectorAll('#jobsBody .jobcard').length"))
      await pg.evaluate("document.querySelector('.jobcard').click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await pg.wait_for_selector("#jobDlg:not([hidden])")
      print(tag, "| Job info shows the name:", await pg.evaluate("__osm.meta.name"), "| title:", await pg.inner_text("#jobT"), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
