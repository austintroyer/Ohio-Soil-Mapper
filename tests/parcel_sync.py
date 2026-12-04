# Signed in: clicking parcels while the job is being backed up must stick (a save racing a backup used to bring back the account's older copy).
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>
# Was: Applicant from the parcel (owner name + mailing address when it reads like a real address), saved clients (save / pick / type the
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
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1400, "height": 900}); await ctx.route("**/query*", q)
    async def slow(route):   # backups take a moment on a real connection
      if route.request.method == "PUT": await asyncio.sleep(0.7)
      await route.continue_()
    await ctx.route("**/api/jobs/**", slow)
    pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    notes = []; await pg.expose_function("noteSeen", lambda t: notes.append(t))
    await pg.goto("http://localhost:8787/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-county','Wayne'); localStorage.setItem('osm1-testuser','racer'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(1500)
    await pg.click("#jobsNew"); await pg.fill("#jnIn", "Race job"); await pg.click("#jnGo"); await pg.wait_for_timeout(800); await pg.click("#ppSel"); await pg.wait_for_timeout(300)   # Select parcel (off by default)
    await pg.evaluate("__osm.syncNow()"); await pg.wait_for_timeout(1500)
    await pg.evaluate(f"__osm.view = {{cx:{X0+S}, cy:{Y0+S/2}, z:18}}"); await pg.wait_for_timeout(1200)
    a = await pg.evaluate(f"__osm.scr({X0+S/2},{Y0+S/2})"); c = await pg.evaluate(f"__osm.scr({X0+1.5*S},{Y0+S/2})")
    await pg.evaluate("new MutationObserver(()=>{const n=document.querySelector('.note, #note, .toast');}).observe(document.body,{childList:true,subtree:true})")
    # click, back up, click, back up... with backups started at the same moment as each click
    seq = [a, c, a, c, a]
    for i, xy in enumerate(seq):
      await pg.evaluate("setTimeout(()=>__osm.syncNow(), 5)"); await pg.mouse.click(*xy); await pg.wait_for_timeout(120 if i % 2 else 600)
      await pg.evaluate("__osm.syncNow()")
    for _ in range(4): await pg.wait_for_timeout(900); await pg.evaluate("__osm.syncNow()")
    await pg.wait_for_timeout(1500)
    sel = await pg.evaluate("[...__osm.selected.keys()].sort()"); print("  picked now:", sel, "| Lot #:", await pg.evaluate("__osm.meta.parcel"))
    check(sel == [101], "after quick clicks during backups the picks stay as clicked (A, C, A, C, A → only A)")
    check(await pg.evaluate("__osm.meta.parcel") == "12-34567.000", "Job info shows the parcel that is picked")
    txt = await pg.evaluate("document.body.innerText")
    check("newer version from your other device" not in txt, "no 'newer version from your other device' message")
    srv = await pg.evaluate("(async()=>{const r=await fetch('/api/jobs',{headers:{authorization:'Bearer test:racer'}});const j=await r.json();const id=__osm.meta.jobId;const g=await fetch('/api/jobs/'+encodeURIComponent(id),{headers:{authorization:'Bearer test:racer'}});const d=await g.json();return ((d.job||d).data||{}).subject?.map(f=>f.id)})()")
    print("  on the account:", srv)
    check(srv == [101], "the account has the same picks")
    print("  errors", errs)
    if errs: fails.append("errors")
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
