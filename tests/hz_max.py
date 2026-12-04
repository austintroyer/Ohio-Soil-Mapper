# The ODH report form has room for 7 horizons (user, 2026-12-04): the soil log and Review stop at 7.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
SET = lambda n: f"(()=>{{const h=__osm.items.find(i=>i.type==='pin');h.field.hz=Array.from({{length:{n}}},(_,k)=>({{hz:'B'+(k+1),top:String(k*10),bot:String(k*10+10),matrix:'',conc:'',depl:'',tex:'sil',clay:'',frag:'',grade:'',size:'',type:'',cons:'',other:'',sug:[]}}));}})()"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      async def reopen():
        await pg.evaluate("document.querySelector('#ilist .irow button.rep')?.click()"); await pg.wait_for_timeout(400)
        if await pg.is_hidden("#logDlg"):
          xy = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');return __osm.scr(h.pts[0][0],h.pts[0][1])})()"); await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(500)
      await pg.evaluate(SET(6)); await reopen()
      check(await pg.evaluate("document.querySelectorAll('#logBody .fz tr.blank').length") == 1, f"{tag}: 6 horizons — one blank row left")
      await pg.tap('#logBody .fz tr.blank [data-col="0"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('#pickPop button')].find(b=>b.textContent==='C').click()"); await pg.wait_for_timeout(400)
      check(await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.hz.length") == 7, "7th horizon added")
      check(await pg.evaluate("document.querySelectorAll('#logBody .fz tr.blank').length") == 0 and await pg.evaluate("!!document.querySelector('#logBody .hzmax')"), f"{tag}: at 7 — no blank row, and a line saying that's all the form holds")
      await pg.screenshot(path=f"/tmp/shots/hzmax_{tag}.png")
      await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      await mode("finalize"); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(800)
      pages = await pg.evaluate("document.querySelectorAll('.fpg').length"); row8 = await pg.evaluate("[...document.querySelectorAll('.ff')].some(b=>/row 8/.test(b.getAttribute('aria-label')))")
      check(pages == 1 and not row8, f"{tag}: Review — one page, no 8th row ({pages} page(s))")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
