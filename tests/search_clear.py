# The search box empties itself (user, 2026-12-04: "it never clears"): after a result is picked, when another job opens or a new one
# starts, and the job's address is no longer put back into it. Tablet and phone.
import asyncio, json
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      ring = [[-81.951, 40.789], [-81.949, 40.789], [-81.949, 40.791], [-81.951, 40.791], [-81.951, 40.789]]
      feat = {"attributes": {"OBJECTID": 77, "LocalParcelID": "12-345", "County": "WAYNE", "SitusAddressAll": "12 OAK RD  WOOSTER 44691"}, "geometry": {"rings": [[[x*111319.49, y] for x, y in ring]]}}
      async def parcels(route):
        await route.fulfill(status=200, body=json.dumps({"features": [feat]}), headers={"content-type": "application/json", "access-control-allow-origin": "*"})
      await ctx.route("**/OhioStatewidePacels_full_view/**", parcels)
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.getElementById('q').value='12 Oak Rd Wooster'; __osm.pick({OBJECTID:77}, true)"); await pg.wait_for_timeout(800)
      check(await pg.evaluate("document.getElementById('q').value") == "", f"{tag}: after a parcel is picked the search box is empty")
      await pg.evaluate("Object.assign(__osm.meta,{address:'12 Oak Rd'}); document.getElementById('q').value='something old'; startBlankJob()"); await pg.wait_for_timeout(300)
      check(await pg.evaluate("document.getElementById('q').value") == "", f"{tag}: a new job starts with an empty search box")
      await pg.evaluate("Object.assign(__osm.meta,{address:'9 Elm St'}); __osm.commit(__osm.snap())")
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"job\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(500)
      check(await pg.evaluate("document.getElementById('q').value") == "", f"{tag}: Job info doesn't put the address back in the search box")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
