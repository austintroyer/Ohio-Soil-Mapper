import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1400,"height":900}); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(600)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])")
    show = lambda: pg.evaluate("__osm.items[0].field.hz.map(z=>`${z.hz} ${z.top}-${z.bot} conc=${z.conc||'-'}${(z.sug||[]).includes('conc')?'*':''} depl=${z.depl||'-'}${(z.sug||[]).includes('depl')?'*':''}`)")
    for pick, bot in [("sil|2","8"),("sil|2","16"),("sil|2","23"),("l|1","43")]:
      await pg.select_option('.hzt tr.blank select[data-r=preset]', pick); await pg.keyboard.type(bot); await pg.wait_for_timeout(80)
    print("A 0-8 / B 8-16 / B 16-23 / B 23-43:", await show())
    print("PSWT:", await pg.evaluate("document.querySelector('.lim[data-k=pswt] [data-l=v]').value"), "| warn:", (await pg.inner_text(".warn"))[:120])
    # evaluator says no redox in Bt2 (clears depletions) -> stays blank, PSWT moves down
    await pg.fill('.hzt tr[data-i="2"] [data-z=depl]', ""); await pg.fill('.hzt tr[data-i="2"] [data-z=conc]', ""); await pg.wait_for_timeout(100)
    print("after clearing row 3:", await show(), "PSWT", await pg.evaluate("document.querySelector('.lim[data-k=pswt] [data-l=v]').value"))
    # evaluator enters depletions in row 2 -> rows below follow its colour
    await pg.fill('.hzt tr[data-i="1"] [data-z=depl]', "10YR 6/1"); await pg.wait_for_timeout(100)
    print("after typing depl in row 2:", await show())
    # evaluator enters PSWT 23 -> redox only from 23 down; n/a -> none
    await pg.fill('.lim[data-k=pswt] [data-l=v]', "23"); await pg.wait_for_timeout(150)
    print("PSWT typed 23:", await show())
    await pg.fill('.lim[data-k=pswt] [data-l=v]', "n/a"); await pg.wait_for_timeout(150)
    print("PSWT typed n/a:", await show())
    print("warn:", await pg.inner_text(".warn") if await pg.query_selector(".warn") else None)
    print("errors", errs); await b.close()
asyncio.run(main())
