# Item list (user, 2026-12-04): a test hole's row has a soil-report button beside Zoom and Delete that opens its report; the item's settings no
# longer show the Soil log line / Open button or the northing-easting. Limiting conditions (soil log and Review): a number stays on its row,
# nothing is left picked, and a tap outside the small keypad keeps what was typed (no OK needed).
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
TOP = lambda sel: f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.bottom<=innerHeight&&r.right<=innerWidth&&!!t&&(t===e||e.contains(t))}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(400)
      # limiting condition in the soil log: keypad, type 9, tap outside
      await pg.tap('#logBody .flim tr[data-r="0"] [data-lv]'); await pg.wait_for_selector("#kpad:not([hidden])")
      await pg.tap('#kpad [data-k="9"]'); await pg.wait_for_timeout(100)
      await pg.touchscreen.tap(W/2, 40 if W >= 820 else 30); await pg.wait_for_timeout(400)
      lim = await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.lim")
      check((lim.get("pswt") or {}).get("v") == "9", f"{tag}: soil log — 9 typed, tap outside: saved without OK ({lim})")
      check(await pg.is_hidden("#kpad") and await pg.is_hidden("#pickPop"), f"{tag}: soil log — nothing opens on the next row")
      await pg.tap('#logBody .flim tr[data-r="1"] [data-lv]'); await pg.wait_for_selector("#kpad:not([hidden])")
      for k in ["3", "0", "ok"]: await pg.tap(f'#kpad [data-k="{k}"]'); await pg.wait_for_timeout(60)
      await pg.wait_for_timeout(300)
      check(await pg.is_hidden("#kpad") and await pg.is_hidden("#pickPop") and not await pg.evaluate("!!document.querySelector('#logBody .picking')"), f"{tag}: soil log — after OK nothing is picked")
      await pg.tap("#logClose"); await pg.wait_for_timeout(300)
      # the list row: report button beside zoom and delete
      if W < 820: await mode("map"); await pg.wait_for_timeout(300); await pg.evaluate("document.getElementById('sheet').classList.add('open')"); await pg.wait_for_timeout(400)   # phones: Evaluate has no list
      btns = await pg.evaluate("(()=>{const r=[...document.querySelectorAll('#ilist .irow')].find(r=>/TH 1/.test(r.innerText));return r?[...r.querySelectorAll('button')].map(b=>b.title):null})()")
      check(btns == ["Soil report", "Zoom to", "Delete"], f"{tag}: test hole row has Soil report, Zoom, Delete ({btns})")
      check(await pg.evaluate(TOP("#ilist .irow button.rep")), f"{tag}: the report button is visible")
      await pg.screenshot(path=f"/tmp/shots/listrep_{tag.replace(' ','_')}.png")
      await pg.tap("#ilist .irow button.rep"); await pg.wait_for_timeout(500)
      check(not await pg.is_hidden("#logDlg"), f"{tag}: it opens the soil report")
      await pg.tap("#logClose"); await pg.wait_for_timeout(300)
      # the item's settings: no Soil log line, no northing / easting
      await mode("map"); await pg.wait_for_timeout(300)
      if W < 820: await pg.evaluate("document.getElementById('sheet').classList.add('open')")
      await pg.evaluate("[...document.querySelectorAll('#ilist .irow')].find(r=>/TH 1/.test(r.innerText)).click()"); await pg.wait_for_timeout(400)
      ptxt = await pg.evaluate("document.getElementById('props').innerText")
      print("  settings:", ptxt.replace("\n", " / ")[:200])
      check("Soil log" not in ptxt and "Open" not in ptxt and "(US ft)" not in ptxt, f"{tag}: settings show no Soil log / Open / northing-easting")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
# Review: the same for limiting conditions on the form
async def review():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
    mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
    await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
    await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose")
    await mode("finalize"); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(800)
    n = await pg.evaluate("[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label').startsWith('Perched Seasonal Water Table — depth')).dataset.n")
    await pg.tap(f'.ff[data-n="{n}"]'); await pg.wait_for_selector("#kpad:not([hidden])"); await pg.tap('#kpad [data-k="9"]'); await pg.wait_for_timeout(100)
    await pg.touchscreen.tap(600, 790); await pg.wait_for_timeout(600)
    v = await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.lim.pswt")
    check(v and v.get("v") == "9", f"Review: 9 typed, tap outside — saved without OK ({v})")
    check(await pg.is_hidden("#kpad") and await pg.is_hidden("#pickPop") and await pg.is_hidden("#finEd") and not await pg.evaluate("!!document.querySelector('.ff.on')"), "Review: nothing is picked after, no jump to the next row")
    check(errs == [], f"Review: no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(review())
