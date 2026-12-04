# Job info tab (user, 2026-12-03 night): every parcel in view labelled inside with owner, address and parcel # (owners fetched per county
# from ODNR in one request). Tablet. State services faked (parcels from tablet_job.py).
import asyncio, json, urllib.parse
src = open(__file__.replace("job_labels.py", "tablet_job.py")).read().split("async def run(")[0]; ns = {}; exec(src, ns)
from playwright.async_api import async_playwright
X0, Y0, S, q, HDR = ns["X0"], ns["Y0"], ns["S"], ns["q"], ns["HDR"]; fails = []; asked = []
ns["P"][103] = ({"OBJECTID":103,"County":"WAYNE","LocalParcelID":"12-34599.000","SitusAddressAll":"900  FAR AWAY RD  WOOSTER 44691","MailAddressAll":"","LandArea":2.0}, ns["sq"](X0+2.6*S, Y0))   # not touching 101
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def q2(route):
  u = route.request.url; d = dict(urllib.parse.parse_qsl(route.request.post_data or ""))
  if "odnr_landbase" in u and " IN (" in d.get("where", ""):
    asked.append(d["where"]); return await route.fulfill(body=json.dumps({"features": [{"attributes": {"PIN": "12-34567.000", "OWNER1": "MILLER MICHAEL J & SARAH"}}, {"attributes": {"PIN": "12-34568.000", "OWNER1": "SMITH FAMILY TRUST"}}]}), content_type="application/json", headers=HDR)
  await q(route)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1180,"height":820}, is_mobile=True, has_touch=True); await ctx.route("**/query*", q2)
    pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(800)
    await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Labels"); await pg.tap("#jnGo"); await pg.wait_for_timeout(700)
    await pg.evaluate(f"__osm.view = {{cx:{X0+S}, cy:{Y0+S/2}, z:18.4}}"); await pg.wait_for_timeout(2500)
    print("  ODNR asked:", asked)
    check(any("12-34567.000" in a and "12-34568.000" in a and "'Wayne'" in a for a in asked), "owners of the parcels in view are asked for in one request (both county spellings)")
    async def dbl(mx, my):
      xy = await pg.evaluate(f"__osm.scr({mx},{my})"); await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(120); await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(900)
    await dbl(X0+S/2, Y0+S/2); await dbl(X0+3.1*S, Y0+S/2)
    check(await pg.evaluate("[...__osm.selected.keys()]") == [103], "a parcel away from the job's parcel replaces it (user, 2026-12-04)")
    check(await pg.evaluate("__osm.meta.parcel") == "12-34599.000", "Job info now has the new parcel")
    print("  note:", await pg.evaluate("[...document.querySelectorAll('.note, #note, .toast')].map(n=>n.textContent).join(' | ')"))
    await dbl(X0+S/2, Y0+S/2)
    check(await pg.evaluate("[...__osm.selected.keys()]") == [101], "picking the first one again switches back")
    await dbl(X0+1.5*S, Y0+S/2)
    check(await pg.evaluate("__osm.selected.size") == 2, "a touching parcel can be added")
    await pg.screenshot(path="/home/claude/shots/job_labels.png")
    await pg.tap('#modeBar [data-mode="evaluate"]'); await pg.wait_for_timeout(800); await pg.screenshot(path="/home/claude/shots/job_labels_eval.png")
    check(not errs, f"no errors {errs}")
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
