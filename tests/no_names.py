import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.click("#logMode"); await pg.wait_for_timeout(100)
    for pick, bot in [("sil|2","8"),("sil|2","16"),("sil|2","23"),("l|1","43")]:
      await pg.select_option('.hzt tr.blank select[data-r=preset]', pick); await pg.keyboard.type(bot); await pg.wait_for_timeout(80)
    rows = lambda: pg.evaluate("__osm.items[0].field.hz.map(z=>[JSON.stringify(z.hz),z.top+'-'+z.bot,z.matrix,z.conc||'-',z.depl||'-',z.tex,z.clay,z.frag,z.grade,z.size,z.type,z.cons].join(' '))")
    print("rows:", await rows())
    await pg.click("#logMode"); await pg.check('.lim2[data-k=pswt] [data-l=present]'); await pg.fill('.lim2[data-k=pswt] [data-l=v]', "16"); await pg.wait_for_timeout(120); await pg.click("#logMode")
    print("PSWT 16:", await rows())
    await pg.fill('.hzt tr[data-i="0"] [data-z=hz]', "A"); await pg.fill('.hzt tr[data-i="3"] [data-z=hz]', "B"); await pg.wait_for_timeout(100)
    print("names typed later:", await pg.evaluate("__osm.items[0].field.hz.map(z=>z.hz)"))
    await pg.fill("#hzQuick", "20-30 sicl grade 2"); await pg.press("#hzQuick", "Enter"); await pg.wait_for_timeout(80)
    print("quick entry row:", (await rows())[-1])
    print("errors", errs); await b.close()
asyncio.run(main())
