# Tablet + phone (user, 2026-12-03): the Job info tab always shows Job info (never the old panel), under the app's header; a small note under the search with a Select parcel switch (off by default).
# Was copied from ppcard.py: Applicant from the parcel (owner name + mailing address when it reads like a real address), saved clients (save / pick / type the
# name), and the Job info labels. State services are faked.
import asyncio, json, math, urllib.parse
from playwright.async_api import async_playwright
R = 6378137.0
def merc(lon, lat): return [math.radians(lon)*R, math.log(math.tan(math.pi/4 + math.radians(lat)/2))*R]
X0, Y0 = merc(-81.935, 40.805); S = 120.0
def sq(x, y): return [[x, y], [x+S, y], [x+S, y+S], [x, y+S], [x, y]]
P = {101: ({"OBJECTID":101,"County":"WAYNE","LocalParcelID":"12-34567.000","SitusAddressAll":"817  SYLVAN SHORES DR  WOOSTER 44691","MailAddressAll":"PO BOX 77  SMITHVILLE OH 44677","LandArea":5.2}, sq(X0, Y0)),
     102: ({"OBJECTID":102,"County":"WAYNE","LocalParcelID":"12-34568.000","SitusAddressAll":"  ","MailAddressAll":"UNKNOWN","LandArea":3.1}, sq(X0+S, Y0))}
HDR = {"Access-Control-Allow-Origin":"*"}; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
async def q(route):
  u = route.request.url; d = dict(urllib.parse.parse_qsl(route.request.post_data or "")) or dict(urllib.parse.parse_qsl(urllib.parse.urlparse(u).query))
  body = {"features": []}
  if "Pacels" in u:
    if "objectIds" in d: body = {"features": [{"attributes": P[int(i)][0], "geometry": {"rings": [P[int(i)][1]]}} for i in d["objectIds"].split(",") if int(i) in P]}
    elif "geometry" in d and "esriGeometryEnvelope" in d.get("geometryType", ""): body = {"features": [{"attributes": a, "geometry": {"rings": [r]}} for a, r in P.values()]}
    elif "where" in d and "SYLVAN" in d["where"].upper(): body = {"features": [{"attributes": P[101][0]}]}
  elif "odnr_landbase" in u and "PIN = '12-34567.000'" in d.get("where", ""): body = {"features": [{"attributes": {"OWNER1": "MILLER MICHAEL J & SARAH", "OWNER2": ""}}]}
  elif "Township" in u: body = {"features": [{"attributes": {"twp_name": "WOOSTER"}}]}
  await route.fulfill(body=json.dumps(body), content_type="application/json", headers=HDR)
async def run(b, W, H, tag):
    ctx = await b.new_context(viewport={"width":W,"height":H}, is_mobile=True, has_touch=True); await ctx.route("**/query*", q)
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-county','Wayne'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Tablet job"); await pg.tap("#jnGo"); await pg.wait_for_timeout(800)
    wide = W >= 820; hdr = "#modeBar" if wide else "#topBar"
    check(await pg.evaluate(topmost(f'{hdr} [data-mode="job"]')), f"{tag}: the app's header (Job info / Evaluate / Review / Map) shows above Job info")
    TOOLS = "[...document.querySelectorAll('.tools > *')].filter(b=>b.offsetParent).every(b=>{const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===b||b.contains(t))})"
    YEL = "(()=>{const b=document.getElementById('ppBar');const c=getComputedStyle(b).backgroundColor.match(/\\d+/g).map(Number);return c[0]>230&&c[1]>200&&c[2]<140})()"
    async def dbl(x, y): await pg.touchscreen.tap(x, y); await pg.wait_for_timeout(120); await pg.touchscreen.tap(x, y); await pg.wait_for_timeout(1200)
    if wide:
      check(not await pg.is_hidden("#jobDlg") and await pg.evaluate(topmost("#ppMsg")) and await pg.evaluate(topmost("#q")), f"{tag}: a new job opens Job info with the search and the parcel note beside it, all visible")
      check("double-tap" in await pg.inner_text("#ppMsg") and await pg.is_hidden("#ppSel") and await pg.is_hidden("#jobEdit"), f"{tag}: the note says to double-tap the parcel; no button")
      check(await pg.evaluate(YEL), f"{tag}: the note is yellow while no parcel is picked")
    else:
      check(not await pg.is_hidden("#jobDlg") and await pg.evaluate(topmost("#jobEdit")) and await pg.inner_text("#jobEdit") == "Find parcel", f"{tag}: Job info has a Find parcel button in its header")
    check(await pg.evaluate(topmost("#jobBack")) and await pg.evaluate(topmost("#jobDone")), f"{tag}: Back to Jobs sits beside the bottom button, both visible")
    check(await pg.evaluate("(()=>{const d=document.querySelector('#jobDlg .dbox');return d.scrollHeight<=d.clientHeight+1})()"), f"{tag}: Job info fits without scrolling")
    await pg.evaluate(f"__osm.view = {{cx:{X0+S/2}, cy:{Y0+S/2}, z:18}}"); await pg.wait_for_timeout(1200)
    xy = await pg.evaluate(f"__osm.scr({X0+S/2},{Y0+S/2})")
    if wide:   # the parcel has to be in the part of the map Job info doesn't cover
      px = (await pg.evaluate(f"__osm.scr({X0+S},{Y0})"))[0] - (await pg.evaluate(f"__osm.scr({X0},{Y0})"))[0]
      want = (430 + W) / 2; await pg.evaluate(f"__osm.view = {{cx:{X0+S/2} - ({want} - {xy[0]})*{S}/{px}, cy:{Y0+S/2}, z:18}}"); await pg.wait_for_timeout(1200)
      xy = await pg.evaluate(f"__osm.scr({X0+S/2},{Y0+S/2})")
    else:
      await pg.tap("#jobEdit"); await pg.wait_for_timeout(500)
      check(await pg.is_hidden("#jobDlg") and await pg.evaluate(topmost("#ppMsg")) and await pg.evaluate(topmost("#ppSel")) and await pg.evaluate(YEL), f"{tag}: Find parcel shows the map, the yellow note and Done")
    await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(800)
    check(await pg.evaluate("__osm.selected.size") == 0, f"{tag}: a single tap doesn't pick the parcel")
    check(await pg.evaluate(TOOLS), f"{tag}: the round map buttons aren't hidden behind the search or the note")
    await pg.wait_for_timeout(400); await dbl(*xy)
    check(await pg.evaluate("__osm.meta.parcel") == "12-34567.000", f"{tag}: double-tapping a parcel picks it and fills Job info")
    check(not await pg.evaluate(YEL), f"{tag}: the note is no longer yellow once a parcel is picked")
    await pg.wait_for_timeout(400); await dbl(*xy)
    check(await pg.evaluate("__osm.selected.size") == 0 and not await pg.evaluate("__osm.meta.parcel"), f"{tag}: double-tapping it again removes it")
    await pg.wait_for_timeout(400); await dbl(*xy)
    check(await pg.evaluate("__osm.selected.size") == 1, f"{tag}: and again picks it")
    if not wide:
      await pg.tap("#ppSel"); await pg.wait_for_timeout(500)
      check(not await pg.is_hidden("#jobDlg") and await pg.is_hidden("#ppBar"), f"{tag}: Done goes back to Job info")
    await pg.screenshot(path=f"/home/claude/shots/tablet_job_{tag}_note.png")
    await pg.tap("#jobDone"); await pg.wait_for_timeout(500)
    check(await pg.evaluate("document.body.dataset.mode") == "evaluate" and await pg.is_hidden("#jobDlg"), f"{tag}: the bottom button goes on to Evaluate")
    await pg.tap(f'{hdr} [data-mode="job"]'); await pg.wait_for_timeout(600)
    check(not await pg.is_hidden("#jobDlg") and await pg.evaluate(topmost('[data-j="county"]')), f"{tag}: the Job info tab always shows the Job info fields (not the old panel)")
    await pg.screenshot(path=f"/home/claude/shots/tablet_job_{tag}.png")
    print(" ", tag, "errors", errs)
    if errs: fails.append("errors")
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b, 1180, 820, "tablet"); await run(b, 820, 1180, "tablet upright"); await run(b, 390, 844, "phone")
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
