# Matrix / concentration / depletion colors (user, 2026-12-04, from the NRCS Field Book v4.0): corrected standard lists, editable in Settings →
# Preferences → Soil Report Menus.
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
      async def lst(col):
        await pg.tap(f'#logBody .fz tr[data-i="0"] [data-col="{col}"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
        r = await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent)"); await pg.touchscreen.tap(5, H - 5); await pg.wait_for_timeout(200); return r
      m, c, d = await lst(2), await lst(3), await lst(4)
      check("10YR 5/5" not in m and "2.5Y 5/5" not in m and "N 5/" in m and "5GY 6/1" in m and m[0] == "Type…" and m[-1] == "—", f"{tag}: Matrix — no in-between chips, gley colors added")
      check(not any(x in c for x in ["10YR 5/7", "7.5YR 5/7", "2.5Y 5/5"]) and all(x in c for x in ["10YR 2/1", "N 2.5/", "5YR 4/6", "7.5YR 4/4"]), f"{tag}: Concentrations — black Mn, Fe-Mn and red Fe added ({c[:6]}…)")
      check("5Y 4/6" not in d and "N 6/" in d and "10YR 6/2" in d and d[-2:] == ["none", "—"], f"{tag}: Depletions — no 5Y 4/6, gley added, none and blank at the bottom")
      await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      await pg.evaluate("openSettings('conc')"); await pg.wait_for_timeout(300)
      v = await pg.evaluate("document.querySelector('#profBody textarea[data-col=conc]')?.value || ''")
      check("10YR 2/1" in v, f"{tag}: Settings → Soil Report Menus → Concentrations lists them")
      await pg.fill("#profBody textarea[data-col=conc]", "7.5YR 5/8\n10YR 2/1"); await pg.tap("#profClose"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('#ilist .irow button.rep')?.click()"); await pg.wait_for_timeout(400)
      if await pg.is_hidden("#logDlg"):
        xy = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');return __osm.scr(h.pts[0][0],h.pts[0][1])})()"); await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(500)
      c = await lst(3)
      check(c == ["Type…", "7.5YR 5/8", "10YR 2/1", "none", "—"], f"{tag}: the soil log uses the edited list ({c})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
