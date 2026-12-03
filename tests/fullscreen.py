import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("computer", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
      before = await pg.evaluate("!!document.fullscreenElement")
      if mob: await pg.tap('#topBar [data-mode="evaluate"]')
      else: await pg.click('#modeBar [data-mode="evaluate"]')
      await pg.wait_for_timeout(300); after = await pg.evaluate("!!document.fullscreenElement")
      await pg.evaluate("document.exitFullscreen && document.fullscreenElement && document.exitFullscreen()"); await pg.wait_for_timeout(300)
      if mob: await pg.tap('#topBar [data-mode="job"]')
      else: await pg.click('#modeBar [data-mode="job"]')
      await pg.wait_for_timeout(300)
      print(tag, "| full screen before any tap:", before, "| after first tap:", after, "| back in after dropping out + a tap:", await pg.evaluate("!!document.fullscreenElement"), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
