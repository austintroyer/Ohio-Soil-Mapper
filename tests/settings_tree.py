# Settings as a tree (user, 2026-12-04): only the current row of tabs shows (big Back to go up), the first tab always picked at every level; the path shows under Settings
# in the side menu (tablets / computers) or as the title (phones), and jumps back up.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
ROWS = "[...document.querySelectorAll('#profTabs .strow')].map(r=>[...r.querySelectorAll('button')].map(b=>b.textContent.replace(' ›','')+(b.getAttribute('aria-selected')==='true'?'*':'')))"
VIS = "(()=>[...document.querySelectorAll('#profTabs button')].every(b=>{const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&b.contains(t)}))()"
TOP = ["Account", "Evaluator Profile", "Preferences", "This Device"]   # Account first (user, 2026-12-04)
def star(lst, i): return [x + ("*" if k == i else "") for k, x in enumerate(lst)]
PROF = ["Profile", "Signature & Stamp"]; PREF = ["Styles", "Observations", "Test Hole Style", "Soil Report Menus", "Report Font", "Email"]
MENUS = ["Land Use / Vegetation", "Limiting Conditions", "Horizons", "Matrix Color", "Concentrations", "Depletions"]
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(800)
      side = await pg.evaluate("!!document.getElementById('jsSet').offsetParent")
      await pg.evaluate("(document.getElementById('jsSet').offsetParent ? document.getElementById('jsSet') : document.getElementById('jobsSet')).click()"); await pg.wait_for_timeout(300)
      path = lambda: pg.evaluate("document.getElementById('jsSetPath').offsetParent ? [...document.querySelectorAll('#jsSetPath button')].map(b=>b.textContent) : [...document.querySelectorAll('#profT button, #profT span')].map(b=>b.textContent)")
      B = ["‹ Back"]
      rows = await pg.evaluate(ROWS)
      check(rows == [star(TOP, 0)] and "Account" in await pg.inner_text("#profBody"), f"{tag}: opens on the top row, Account picked and showing ({rows})")
      await pg.tap('#profTabs [data-sid="profile"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate("!!document.querySelector('#profBody [data-p=name]')") and await pg.evaluate(VIS), f"{tag}: Evaluator Profile shows the profile")
      await pg.tap('#profTabs [data-sid="prefs"]'); await pg.wait_for_timeout(300)
      rows = await pg.evaluate(ROWS)
      check(rows == [B + star(PREF, 0)] and await pg.evaluate("!!document.querySelector('#profBody #libBody')"), f"{tag}: Preferences — only its row shows, with Back, Styles picked ({rows})")
      await pg.tap('#profTabs [data-sid="menus"]'); await pg.wait_for_timeout(200)
      rows = await pg.evaluate(ROWS)
      check(rows == [B + star(MENUS, 0)] and await pg.evaluate("!!document.getElementById('setLanduse')") and await pg.evaluate(VIS), f"{tag}: Soil Report Menus — only its row, Land Use / Vegetation picked ({rows})")
      bk = await pg.evaluate("(()=>{const b=document.querySelector('#profTabs .stback').getBoundingClientRect();return [Math.round(b.width),Math.round(b.height)]})()")
      check(bk[1] >= 44 and bk[0] >= 70, f"{tag}: a big Back button ({bk})")
      pth = await path(); print("   path:", pth)
      check(pth[-3:] == ["Preferences", "Soil Report Menus", "Land Use / Vegetation"], f"{tag}: the path shows {'in the side menu under Settings' if side else 'as the title'}")
      await pg.screenshot(path=f"/tmp/shots/settree_{tag.replace(' ','_')}.png")
      await pg.tap('#profTabs [data-sid="depl"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate("!!document.querySelector('#profBody textarea[data-col=depl]')"), f"{tag}: Depletions shows its colors")
      await pg.tap('#profTabs .stback'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(ROWS) == [B + star(PREF, 3)], f"{tag}: Back goes up to Preferences' row, Soil Report Menus picked")
      await pg.tap('#profTabs .stback'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(ROWS) == [star(TOP, 2)], f"{tag}: Back again — the top row, no Back button")
      await pg.tap('#profTabs [data-sid="device"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(ROWS) == [star(TOP, 3)] and "Layout" in await pg.inner_text("#profBody") and "Simulate GPS" not in await pg.inner_text("#profBody") and "this device" in await pg.inner_text("#profBody"), f"{tag}: This Device shows its settings (no Simulate GPS; Install app on this device)")
      await pg.tap('#profTabs [data-sid="account"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(ROWS) == [star(TOP, 0)] and "Account" in await pg.inner_text("#profBody"), f"{tag}: Account is its own tab")
      await pg.evaluate("openSettings('landuse')"); await pg.wait_for_timeout(200)
      sel = '#jsSetPath [data-sp="prefs"]' if side else '#profT [data-sp="prefs"]'
      await pg.tap(sel); await pg.wait_for_timeout(200)
      check(await pg.evaluate(ROWS) == [B + star(PREF, 0)], f"{tag}: tapping Preferences in the path shows its row")
      if side: await pg.tap("#jsSet")
      else: await pg.tap('#profT [data-sp=""]')
      await pg.wait_for_timeout(200)
      check(await pg.evaluate(ROWS) == [star(TOP, 0)], f"{tag}: Settings goes back to the top")
      await pg.tap("#profClose"); await pg.wait_for_timeout(200)
      check(await pg.is_hidden("#jsSetPath"), f"{tag}: the path goes when Settings closes")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
