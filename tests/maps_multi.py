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
    check(await pg.is_hidden("#pvRepl"), "no Replace map button (user)")
    n = await pg.evaluate("document.querySelectorAll('#pvMaps .pvm img').length"); print("  thumbnails:", n)
    check(n == 2 and await pg.evaluate("(()=>{const r=document.getElementById('pvRep').getBoundingClientRect(),m=document.getElementById('pvMaps').getBoundingClientRect();return m.top>=r.bottom-1})()"), "two little map pictures, below the Add another map button")
    await pg.tap('[data-mrep="1"]'); await pg.wait_for_function("!document.getElementById('pvRep').disabled && /replaced/.test(document.getElementById('pvMsg').innerText)", timeout=30000)
    check(await pg.evaluate("__osm.mapCount()") == 2, "Use this view replaces map 1, still 2 maps")
    pg.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await pg.tap('[data-mdel="1"]'); await pg.wait_for_function("/deleted/.test(document.getElementById('pvMsg').innerText)", timeout=10000); await pg.wait_for_timeout(300)
    check(await pg.evaluate("__osm.mapCount()") == 1 and await pg.evaluate("document.querySelectorAll('#pvMaps .pvm').length") == 1, "deleting map 1 leaves 1 map (map 2 moves up)")
    await pg.screenshot(path="/home/claude/shots/pv_maps.png")
    r = await pg.evaluate("__osm.reportPages()"); print("  report pages:", r)
    check(r["maps"] == 1, "the report has the remaining map")
    print("  errors", errs); await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
