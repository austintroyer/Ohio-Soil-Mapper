import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])")
    show = lambda: pg.evaluate("__osm.items[0].field.hz.map(z=>`${z.hz} ${z.top}-${z.bot}: ${z.conc||'-'} / ${z.depl||'-'}`)")
    for tex, bot in [("sil","11"),("sil","20"),("sicl","30"),("sil","45")]:
      await pg.select_option('.qt tr.blank [data-q=tex]', tex); await pg.keyboard.type(bot); await pg.wait_for_timeout(80)
    print("PSWT not checked:", await show())
    await pg.check('.lim2[data-k=pswt] [data-l=present]'); await pg.wait_for_timeout(80)
    for v in ["20", "11", None]:
      if v: await pg.fill('.lim2[data-k=pswt] [data-l=v]', v)
      else: await pg.uncheck('.lim2[data-k=pswt] [data-l=present]'); v = "unchecked"
      await pg.wait_for_timeout(120)
      print(f"PSWT {v:>4}:", await show(), "| warn:", (await pg.inner_text(".warn"))[:60] if await pg.query_selector(".warn") else "none")
    print("errors", errs); await b.close()
asyncio.run(main())
