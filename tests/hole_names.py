import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.tap('#topBar [data-mode="evaluate"]'); await pg.wait_for_timeout(150)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(150)
    print("buttons:", await pg.inner_text("#evHole"), "|", await pg.inner_text("#evObs"))
    async def add(typed=None):
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); sug = await pg.input_value("#hnIn")
      if typed is not None: await pg.fill("#hnIn", typed)
      await pg.press("#hnIn", "Enter"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose"); await pg.wait_for_timeout(150); return sug
    s1 = await add(); s2 = await add(); s3 = await add("TH 7"); s4 = await add(); s5 = await add("Hole-A1"); s6 = await add()
    await pg.screenshot(path="/home/claude/shots/hole_name.png")
    await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.screenshot(path="/home/claude/shots/hole_name_dlg.png"); await pg.tap("#hnX")
    print("suggested:", [s1, s2, s3, s4, s5, s6])
    print("holes:", await pg.evaluate("__osm.items.filter(i=>i.type==='pin').map(i=>i.label)"), "| cancel added nothing:", await pg.evaluate("__osm.items.length"), errs)
    await b.close()
asyncio.run(main())
