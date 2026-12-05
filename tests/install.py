import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for ua,name in [("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1","iphone"),(None,"android")]:
      ctx = await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True, **({"user_agent":ua} if ua else {})); pg = await ctx.new_page(); errs=[]
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.setItem('osm-install-snooze', String(Date.now()+864e6))"); await pg.reload(); await pg.wait_for_timeout(500)
      await pg.evaluate("openSettings('device')"); await pg.wait_for_timeout(200); await pg.click('[data-set="install"]'); await pg.wait_for_timeout(200)   # Settings → This Device → Install app on this device
      print(name, "banner shown:", not await pg.is_hidden("#install"), "|", (await pg.inner_text("#install")).replace("\n"," "), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
