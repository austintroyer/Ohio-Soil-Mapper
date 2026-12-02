import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])")
    show = lambda: pg.evaluate("__osm.items[0].field.hz.map(z=>`${z.hz} ${z.top}-${z.bot}: ${z.conc||'-'} / ${z.depl||'-'}`)")
    for pick, bot in [("sil|2","11"),("sil|2","20"),("sicl|2","30"),("sil|1","45")]:
      await pg.select_option('.hzt tr.blank select[data-r=preset]', pick); await pg.keyboard.type(bot); await pg.wait_for_timeout(80)
    print("no PSWT yet (guess):", await show())
    for v in ["20", "11", ">45"]:
      await pg.fill('.lim[data-k=pswt] [data-l=v]', v); await pg.wait_for_timeout(120)
      print(f"PSWT {v:>4}:", await show(), "| warn:", (await pg.inner_text(".warn"))[:60] if await pg.query_selector(".warn") else "none")
    print("errors", errs); await b.close()
asyncio.run(main())
