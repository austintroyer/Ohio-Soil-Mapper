import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.evaluate("document.getElementById('simItem').click()")
    async def shoot(): await pg.evaluate("__osm.gpsStart()"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(100)
    async def cells(rows):
      for i,r in enumerate(rows):
        for col,v in enumerate(r):
          sel=f'.fz tr[data-i="{i}"] [data-col="{col}"]'
          if await pg.evaluate(f"document.querySelector('{sel}').classList.contains('pk')"):
            if not await pg.evaluate(f"!document.getElementById('pickPop').hidden && document.querySelector('{sel}').classList.contains('picking')"): await pg.click(sel)
            await pg.click(f'#pickPop button[data-v="{v}"]')
          else: await pg.fill(sel, v); await pg.press(sel, "Enter")
          await pg.wait_for_timeout(30)
    await shoot(); await cells([["A","8","10YR 4/3"],["B","30","10YR 5/4"]]); await pg.keyboard.press("Escape"); await pg.fill('.flim [data-lv="pswt"]', "8"); await pg.click("#logClose")
    await shoot(); await cells([["Ap","10","10YR 3/2"]]); await pg.click("#logClose")
    await shoot(); print("Copy button visible on new hole:", await pg.is_visible("#logCopy"))
    await pg.click("#logCopy"); await pg.wait_for_timeout(60)
    print("menu:", await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(o=>o.textContent)"))
    th1 = await pg.evaluate("String(__osm.items[0].id)"); await pg.click(f'#pickPop button[data-v="{th1}"]'); await pg.wait_for_timeout(100)
    print("Copy button hidden after copying:", await pg.is_hidden("#logCopy"))
    print("TH3 copied TH1:", await pg.evaluate("__osm.items.at(-1).field.hz.map(z=>z.hz+' '+z.top+'-'+z.bot+' '+z.matrix).join(' | ')"), "| PSWT", await pg.evaluate("document.querySelector('.flim [data-lv=pswt]').value"))
    await pg.screenshot(path="/home/claude/shots/copyhdr.png", clip={"x":0,"y":0,"width":1400,"height":120})
    print("errors", errs); await b.close()
asyncio.run(main())
