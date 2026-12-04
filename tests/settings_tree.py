# Settings as a tree (user's sketches, 2026-12-04): each tab row opens the next level; the path shows under Settings in the side menu
# (tablets / computers) or as the title (phones), and jumps back up.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
TABS = "[...document.querySelectorAll('#profTabs button')].map(b=>b.textContent.replace('›','').trim()+(b.getAttribute('aria-selected')==='true'?'*':''))"
VIS = "(()=>[...document.querySelectorAll('#profTabs button')].every(b=>{const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&b.contains(t)}))()"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(800)
      side = await pg.evaluate("!!document.getElementById('jsSet').offsetParent")
      await pg.evaluate("(document.getElementById('jsSet').offsetParent ? document.getElementById('jsSet') : document.getElementById('jobsSet')).click()"); await pg.wait_for_timeout(300)
      path = lambda: pg.evaluate("document.getElementById('jsSetPath').offsetParent ? [...document.querySelectorAll('#jsSetPath button')].map(b=>b.textContent) : [...document.querySelectorAll('#profT button, #profT span')].map(b=>b.textContent)")
      check(await pg.evaluate(TABS) == ["Evaluator Profile", "Preferences", "This Device"] and await pg.evaluate(VIS), f"{tag}: Settings opens with Evaluator Profile · Preferences · This Device")
      await pg.tap('#profTabs [data-sid="prefs"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(TABS) == ["Styles", "Observations", "Soil Report Menus", "Email"] and await pg.evaluate(VIS), f"{tag}: Preferences opens its own row ({await pg.evaluate(TABS)})")
      await pg.tap('#profTabs [data-sid="styles"]'); await pg.wait_for_timeout(300)
      check(await pg.evaluate(TABS) == ["Styles*", "Observations", "Soil Report Menus", "Email"] and await pg.evaluate("!!document.querySelector('#profBody #libBody .lrow, #profBody #libBody [data-new]')"), f"{tag}: Styles shows the styles library right there")
      await pg.tap('#profTabs [data-sid="menus"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(TABS) == ["Land Use / Vegetation", "Limiting Conditions", "Horizons"], f"{tag}: Soil Report Menus opens the next row ({await pg.evaluate(TABS)})")
      await pg.tap('#profTabs [data-sid="landuse"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate("!!document.getElementById('setLanduse')"), f"{tag}: Land Use / Vegetation shows its list")
      pth = await path(); print("   path:", pth)
      check(pth[-3:] == ["Preferences", "Soil Report Menus", "Land Use / Vegetation"], f"{tag}: the path shows {'in the side menu under Settings' if side else 'as the title'}")
      await pg.screenshot(path=f"/tmp/shots/settree_{tag.replace(' ','_')}.png")
      sel = '#jsSetPath [data-sp="prefs"]' if side else '#profT [data-sp="prefs"]'
      await pg.tap(sel); await pg.wait_for_timeout(200)
      check(await pg.evaluate(TABS) == ["Styles", "Observations", "Soil Report Menus", "Email"], f"{tag}: tapping Preferences in the path jumps back up")
      if side:
        await pg.tap("#jsSet"); await pg.wait_for_timeout(200)
        check(await pg.evaluate(TABS) == ["Evaluator Profile", "Preferences", "This Device"], f"{tag}: Settings in the side menu goes back to the top")
      else:
        await pg.tap('#profT [data-sp=""]'); await pg.wait_for_timeout(200)
        check(await pg.evaluate(TABS) == ["Evaluator Profile", "Preferences", "This Device"], f"{tag}: Settings in the title goes back to the top")
      await pg.tap('#profTabs [data-sid="profile"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate(TABS) == ["Profile", "Signature & Stamp", "Report Numbers", "Account"], f"{tag}: Evaluator Profile's row ({await pg.evaluate(TABS)})")
      await pg.tap('#profTabs [data-sid="details"]'); await pg.wait_for_timeout(200)
      check(await pg.evaluate("!!document.querySelector('#profBody [data-p=name]') && !document.querySelector('#profBody [data-img]')"), f"{tag}: Profile shows just the profile fields")
      await pg.tap("#profClose"); await pg.wait_for_timeout(200)
      check(await pg.is_hidden("#jsSetPath"), f"{tag}: the path goes when Settings closes")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
