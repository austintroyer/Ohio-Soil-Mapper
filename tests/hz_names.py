# Horizon names (user, 2026-12-04): typed in — no built-in list, no builder — unless the evaluator lists their own in Settings → Preferences →
# Soil Report Menus → Horizons; then the Horizon box is a dropdown of them (Type… on top, the blank at the bottom). Soil log and Review.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(400)
      cell = '#logBody .fz tr[data-i="0"] [data-col="0"]'
      check(await pg.evaluate(f"document.querySelector('{cell}').tagName") == "INPUT", f"{tag}: no list of your own — the Horizon box is a box to type in")
      await pg.tap(cell); await pg.wait_for_timeout(200)
      check(await pg.is_hidden("#pickPop") and await pg.is_hidden("#hzb") if await pg.evaluate("!!document.getElementById('hzb')") else await pg.is_hidden("#pickPop"), f"{tag}: no dropdown, no builder")
      await pg.fill(cell, "Bt1"); await pg.press(cell, "Enter"); await pg.wait_for_timeout(300)
      check(await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.hz[0]?.hz") == "Bt1", f"{tag}: typed Bt1 is saved")
      await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      # your own list in Settings
      await pg.evaluate("openSettings('hz')"); await pg.wait_for_timeout(300)
      check(await pg.evaluate("!!document.getElementById('setHzList') && document.getElementById('setHzList').value === ''"), f"{tag}: Settings → … → Soil Report Menus → Horizons, empty to start")
      await pg.fill("#setHzList", "Ap\nBt1\nBt2\nBtx"); await pg.wait_for_timeout(100); await pg.tap("#profClose"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('#ilist .irow button.rep')?.click()"); await pg.wait_for_timeout(400)
      if await pg.is_hidden("#logDlg"):
        xy = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');return __osm.scr(h.pts[0][0],h.pts[0][1])})()"); await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(500)
      cell2 = '#logBody .fz tr[data-i="1"] [data-col="0"]'
      check(await pg.evaluate(f"document.querySelector('{cell2}').tagName") == "BUTTON", f"{tag}: with a list, the Horizon box is a dropdown")
      await pg.tap(cell2); await pg.wait_for_selector("#pickPop:not([hidden])")
      lst = await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent)")
      check(lst == ["Type…", "Ap", "Bt1", "Bt2", "Btx", "—"], f"{tag}: Type… on top, your names, the blank at the bottom ({lst})")
      await pg.evaluate("[...document.querySelectorAll('#pickPop button')].find(b=>b.textContent==='Bt2').click()"); await pg.wait_for_timeout(300)
      check(await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.hz[1]?.hz") == "Bt2", f"{tag}: picked Bt2")
      await pg.touchscreen.tap(5, H - 5); await pg.wait_for_timeout(200)
      await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      await mode("finalize"); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(800)
      n = await pg.evaluate("[...document.querySelectorAll('.ff')].find(b=>/row 1 · Horizon/.test(b.getAttribute('aria-label')))?.dataset.n")
      await pg.tap(f'.ff[data-n="{n}"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      lst = await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent)")
      check(lst[0] == "Type…" and lst[-1] == "—" and "Btx" in lst and "Build…" not in lst, f"{tag}: Review uses your list too ({lst})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
