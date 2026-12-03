import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag,w,h,mob in [("phone",390,844,True),("landscape",780,360,True),("desktop",1400,900,False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      await pg.evaluate("document.getElementById('jobsNew').click(); document.getElementById('jnGo').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await pg.wait_for_selector("#jobDlg:not([hidden])"); await pg.wait_for_timeout(200)
      r = await pg.evaluate("(()=>{const b=document.querySelector('#jobDlg .dbox').getBoundingClientRect(), d=document.querySelector('#jobDone').getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height), Math.round(d.bottom)]})()")
      print(tag, "| Job screen box (left, top, width, height):", r[:4], "| Done button bottom:", r[4], "of", h)
      await pg.screenshot(path=f"/home/claude/shots/screen_job_{tag}.png")
      await pg.click("#jobDone") if not mob else await pg.tap("#jobDone"); await pg.wait_for_timeout(200)
      await pg.evaluate("openSettings ? 0 : 0") if False else None
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"settings\"]').click()"); await pg.wait_for_selector("#profDlg:not([hidden])"); await pg.wait_for_timeout(200)
      await pg.screenshot(path=f"/home/claude/shots/screen_settings_{tag}.png")
      print(tag, "| errors", errs); await ctx.close()
    await b.close()
asyncio.run(main())
