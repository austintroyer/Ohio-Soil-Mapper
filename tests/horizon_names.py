import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem")
    async def hole(style, landuse, rename=None):
      await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])")
      if style:
        await pg.click("#logProfile"); await pg.click(f'label:has(input[name=pfHZ][value={style}])'); await pg.click("#profClose")
      if landuse: 
        await pg.evaluate("document.querySelector('details[data-sec=site]').open=true"); await pg.wait_for_timeout(50); await pg.fill('[data-f="landuse"]', landuse)
      for k,(pick,bot) in enumerate([("sil|2","8"),("sil|2","16"),("sicl|2","28")]):
        await pg.select_option('.hzt tr.blank select[data-r=preset]', pick); await pg.keyboard.type(bot); await pg.wait_for_timeout(60)
        if rename and k == 1: await pg.fill('.hzt tr[data-i="1"] [data-z=hz]', rename); await pg.wait_for_timeout(60)
      names = await pg.evaluate("(()=>{const it=__osm.items.at(-1);return it.field.hz.map(z=>z.hz).join(', ')})()")
      await pg.click("#logClose"); return names
    print("default style:", await hole(None, ""))
    print("detailed, corn field:", await hole("detailed", "corn field"))
    print("detailed, woods:", await hole(None, "woods"))
    print("plain, user renames 2nd to Bt1:", await hole("plain", "", "Bt1"))
    print("errors", errs); await b.close()
asyncio.run(main())
