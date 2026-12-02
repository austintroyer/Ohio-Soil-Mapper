import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.click("#logMode"); await pg.wait_for_timeout(100)
    await pg.evaluate("document.querySelector('details[data-sec=site]').open=true"); await pg.wait_for_timeout(100)
    for key,v in [("method","probe"),("landform","Terrace"),("position","Footslope"),("shape","Concave")]:
      await pg.tap(f'[data-chip="{key}"] button[data-v="{v}"]'); await pg.wait_for_timeout(80)
    print(await pg.evaluate("(()=>{const f=__osm.items[0].field;return [f.method,f.landform,f.position,f.shape].join(', ')})()"), errs)
    await b.close()
asyncio.run(main())
