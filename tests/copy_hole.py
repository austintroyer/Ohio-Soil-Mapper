import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile, name):
    pg = await (await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile)).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem")
    async def shoot(): await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(100)
    async def fill(rows, pswt=None):
      for tex, bot in rows:
        await pg.select_option('.qt tr.blank [data-q=tex]', tex); await pg.wait_for_timeout(60); await pg.keyboard.type(bot); await pg.wait_for_timeout(60)
      if pswt: await pg.check('.lim2[data-k=pswt] [data-l=present]'); await pg.wait_for_timeout(60); await pg.keyboard.type(pswt); await pg.wait_for_timeout(80)
    hz = lambda: pg.evaluate("__osm.items.at(-1).field.hz.map(z=>z.top+'-'+z.bot+' '+z.tex+(z.depl?' depl':'')).join(' | ')")
    await shoot(); print(name, "TH1 copy row shown:", bool(await pg.query_selector("#copySrc"))); await fill([("sil","8"),("sil","16"),("sil","23"),("l","43")], "16"); await pg.click("#logClose")
    await shoot(); await fill([("sil","10"),("sicl","24"),("sil","40")], "24"); await pg.click("#logClose")
    await shoot()
    print("   TH3 menu:", await pg.evaluate("[...document.querySelectorAll('#copySrc option')].map(o=>o.textContent)"))
    await pg.click('[data-a="copyprev"]'); await pg.wait_for_timeout(120)
    print("   TH3 copied last (TH2):", await hz(), "| PSWT", await pg.evaluate("__osm.items.at(-1).field.lim.pswt && __osm.items.at(-1).field.lim.pswt.v"))
    await pg.click("#logClose"); await shoot()
    th1 = await pg.evaluate("String(__osm.items[0].id)"); await pg.select_option("#copySrc", th1); await pg.click('[data-a="copyprev"]'); await pg.wait_for_timeout(120)
    print("   TH4 copied TH1 from menu:", await hz())
    await pg.fill('.qt tr[data-i="1"] [data-z=bot]', "18"); await pg.wait_for_timeout(80)
    print("   TH4 after changing a depth:", await hz())
    await pg.screenshot(path=f"/home/claude/shots/copy_{name}.png"); print("   errors", errs)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1400,900,False,"desktop"); await run(b,390,844,True,"phone"); await b.close()
asyncio.run(main())
