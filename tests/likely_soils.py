import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.click("#logMode"); await pg.wait_for_timeout(100)
    opts = lambda: pg.evaluate("[...document.querySelectorAll('.hzt tr.blank select[data-r=preset] option')].slice(0,7).map(o=>o.textContent)")
    print("first row:", await opts())
    await pg.select_option('.hzt tr.blank select[data-r=preset]', 'sil|2'); await pg.keyboard.type("9"); await pg.wait_for_timeout(80)
    print("under A sil 2:", await opts())
    await pg.select_option('.hzt tr.blank select[data-r=preset]', 'sicl|2'); await pg.keyboard.type("20"); await pg.wait_for_timeout(80)
    print("under B sicl 2:", await opts())
    print("errors", errs); await b.close()
asyncio.run(main())
