# More than one map in the report (user, 2026-12-03 night): Add map to report, then Add another map; Replace map N; all go in the report
# (after the forms); Documents lists them. Tablet size.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1180,"height":820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(800)
    await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Maps"); await pg.tap("#jnGo"); await pg.wait_for_timeout(600)
    await pg.tap('#modeBar [data-mode="map"]'); await pg.wait_for_timeout(400)
    await pg.tap("#tbMap"); await pg.wait_for_timeout(1200)
    check((await pg.inner_text("#pvRep")).strip() == "Add map to report" and await pg.is_hidden("#pvRepl"), "first time: Add map to report")
    await pg.tap("#pvRep"); await pg.wait_for_function("!document.getElementById('pvRep').disabled && /added/.test(document.getElementById('pvMsg').innerText)", timeout=30000)
    check(await pg.evaluate("__osm.mapCount()") == 1 and (await pg.inner_text("#pvRep")).strip() == "Add another map", "after adding: 1 map, and the button offers Add another map")
    await pg.tap("#pvRep"); await pg.wait_for_function("!document.getElementById('pvRep').disabled && /Map 2 added/.test(document.getElementById('pvMsg').innerText)", timeout=30000)
    check(await pg.evaluate("__osm.mapCount()") == 2, "Add another map makes 2 maps")
    check(not await pg.is_hidden("#pvRepl") and "map 2" in (await pg.inner_text("#pvRepl")).lower(), "Replace map 2 offered")
    await pg.tap("#pvRepl"); await pg.wait_for_function("!document.getElementById('pvRep').disabled && /replaced/.test(document.getElementById('pvMsg').innerText)", timeout=30000)
    check(await pg.evaluate("__osm.mapCount()") == 2, "replacing keeps 2 maps")
    r = await pg.evaluate("__osm.reportPages()"); print("  report pages:", r)
    check(r["maps"] == 2, "the report has both maps")
    print("  errors", errs); await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
