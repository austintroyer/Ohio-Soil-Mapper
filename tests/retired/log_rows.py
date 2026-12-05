import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag,w,h,mob in [("portrait",390,844,True),("landscape",780,360,True),("desktop",1400,900,False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(150)
      await pg.evaluate("__osm.gpsStart()"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(200)
      await pg.screenshot(path=f"/home/claude/shots/log_{tag}.png")
      head = await pg.evaluate("[...document.querySelectorAll('#logDlg .loghead button')].filter(b=>!b.hidden).map(b=>b.textContent)")
      rows = await pg.evaluate("document.querySelectorAll('#logBody .fz tbody tr').length")
      limh = await pg.evaluate("Math.round(document.querySelector('#logBody .flim').getBoundingClientRect().height)")
      # type a depth in the 3rd blank row: it should become horizon 1
      await pg.evaluate("(()=>{const el=document.querySelector('#logBody .fz tr[data-i=\"2\"] input.bot');el.focus();})()")
      await pg.keyboard.type("9"); await pg.wait_for_timeout(200)
      hz = await pg.evaluate("__osm.items[0].field.hz.map(z=>z.top+'-'+z.bot)")
      rows2 = await pg.evaluate("document.querySelectorAll('#logBody .fz tbody tr').length")
      print(tag, "| header buttons:", head, "| rows on open:", rows, "| limits table height:", limh, "| typed in row 3 ->", hz, "| rows now:", rows2, errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
