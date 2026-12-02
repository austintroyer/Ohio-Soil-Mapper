import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900}, accept_downloads=True)).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(150)
    show = lambda: pg.evaluate("[...document.querySelectorAll('.flim [data-lv]')].map(b=>b.dataset.lv+'='+b.textContent+(b.classList.contains('dflt')?'(grey)':'')).join('  ')")
    print("new hole:", await show())
    await pg.click('.fz tr.blank [data-col="0"]'); await pg.click('#pickPop button[data-v="A"]'); await pg.wait_for_timeout(60); await pg.keyboard.type("40"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(80)
    await pg.keyboard.press("Escape")
    await pg.click('.flim [data-lv="pswt"]'); await pg.click('#pickPop button[data-v="__deep"]'); await pg.wait_for_timeout(60); await pg.keyboard.press("Escape")
    print("PSWT >depth:", await show())
    await pg.click('.flim [data-lv="pswt"]'); await pg.click('#pickPop button[data-v=""]'); await pg.wait_for_timeout(60); await pg.keyboard.press("Escape")
    print("PSWT cleared:", await show())
    async with pg.expect_download(timeout=20000) as d: await pg.click("#logPdf")
    await (await d.value).save_as("/home/claude/shots/na.pdf"); print("errors", errs); await b.close()
asyncio.run(main())
