import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-evaluator', JSON.stringify({notFound:'60'}))"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])")
    lim = lambda: pg.evaluate("[...document.querySelectorAll('.lim2')].map(e=>e.dataset.k+'='+(e.classList.contains('on')?e.querySelector('[data-l=v]').value:e.querySelector('.nf').textContent)).join('  ')")
    for tex, bot in [("sil","8"),("sil","16"),("sil","23"),("l","48")]:
      await pg.select_option('.qt tr.blank [data-q=tex]', tex); await pg.wait_for_timeout(60); await pg.keyboard.type(bot); await pg.wait_for_timeout(80)
    print("dug to 48 (old >60 setting migrated):", await lim())
    await pg.fill('.qt tr[data-i="3"] [data-z=bot]', "52"); await pg.wait_for_timeout(100); print("dug to 52:", await lim())
    await pg.click("#logProfile"); print("options:", await pg.evaluate("[...document.querySelectorAll('input[name=pfNF]')].map(i=>i.parentElement.textContent+(i.checked?' *':''))"))
    await pg.click('label:has(input[name=pfNF][value=na])'); await pg.click("#profClose"); print("n/a chosen:", await lim())
    print("errors", errs); await b.close()
asyncio.run(main())
