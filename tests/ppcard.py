# Applicant from the parcel (owner name + mailing address when it reads like a real address), saved clients (save / pick / type the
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
    for tag, w, h, mob in [("desktop", 1400, 900, False), ("phone", 390, 844, True)]:
      ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=mob, has_touch=mob); await ctx.route("**/query*", q)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-county','Wayne'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(700)
      tap = pg.tap if mob else pg.click
      await tap("#jobsNew"); await pg.fill("#jnIn", "Julie Example"); await tap("#jnGo"); await pg.wait_for_timeout(600)
      check(await pg.inner_text("#ppT") == "Click the job's parcel(s) to fill in job info", f"{tag}: new title")
      info = await pg.evaluate("[...document.querySelectorAll('#ppInfo div')].map(d=>d.innerText.replace(/\\n/g,': '))"); print(" ", tag, "before:", info)
      check(len(info) == 8 and all(i.endswith("—") for i in info), f"{tag}: all job fields shown, blank before a parcel is picked")
      if not mob:
        r = await pg.evaluate("(()=>{const c=document.getElementById('ppCard').getBoundingClientRect(),t=document.getElementById('oTop').getBoundingClientRect(),j=document.querySelector('#jobDlg .dbox').getBoundingClientRect();return {top:Math.round(c.top),barBottom:Math.round(t.bottom),centre:Math.round(c.left+c.width/2),mapCentre:Math.round(j.right+(innerWidth-j.right)/2)}})()")
        print("  placement:", r)
        check(r["top"] - r["barBottom"] < 16 and abs(r["centre"] - r["mapCentre"]) < 4, "desktop: panel at the top centre of the map, right under the bar")
        hh = await pg.evaluate("Math.round(document.getElementById('ppCard').getBoundingClientRect().height)"); print("  panel height:", hh)
        check(hh <= 200, "desktop: the panel is compact (about 200 px or less)")
        check(await pg.evaluate(topmost('[data-j=\"parcel\"]')) and await pg.evaluate("getComputedStyle(document.getElementById('sheet')).display==='none'"), "desktop: the Job info fields stay open on the left (no parcel/pin list)")
        check(await pg.evaluate("document.getElementById('ppCard').contains(document.getElementById('q'))") and await pg.evaluate(topmost("#q")), "desktop: the map search is inside the panel")
      await pg.screenshot(path=f"/home/claude/shots/ppcard_empty_{tag}.png")
      if mob and not await pg.is_visible("#q"): await tap("#ppSearch")
      await pg.fill("#q", "817 sylvan"); await pg.press("#q", "Enter"); await pg.wait_for_timeout(1800)
      check(await pg.evaluate("__osm.selected.size") == 0, f"{tag}: the search result only takes you to the parcel (nothing picked yet)")
      cx, cy = X0 + S/2, Y0 + S/2
      xy = await pg.evaluate(f"__osm.scr({cx},{cy})"); print("  parcel on screen at", [round(v) for v in xy])
      if not mob:
        await pg.mouse.move(xy[0] + 3, xy[1] + 3); await pg.wait_for_timeout(150)
        tip = await pg.evaluate("(()=>{const t=document.getElementById('ctip');return t.hidden?null:t.innerText})()"); print("  hint:", repr(tip))
        check(bool(tip) and "Click to select parcel(s)" in tip, "desktop: a hint by the mouse says to click to select parcel(s)")
        await pg.screenshot(path="/home/claude/shots/ppcard_hint.png")
      await tap("#map", position={"x": xy[0] - (await pg.evaluate("document.getElementById('map').getBoundingClientRect().left")), "y": xy[1] - (await pg.evaluate("document.getElementById('map').getBoundingClientRect().top"))}); await pg.wait_for_timeout(500)
      check(await pg.evaluate("__osm.selected.size") == 1, f"{tag}: clicking the parcel picks it")
      await tap("#map", position={"x": xy[0] - (await pg.evaluate("document.getElementById('map').getBoundingClientRect().left")), "y": xy[1] - (await pg.evaluate("document.getElementById('map').getBoundingClientRect().top"))}); await pg.wait_for_timeout(500)
      check(await pg.evaluate("__osm.selected.size") == 0, f"{tag}: clicking it again unpicks it")
      check(await pg.evaluate("!__osm.meta.parcel && !__osm.meta.client"), f"{tag}: unpicking clears what the parcel filled in")
      await tap("#map", position={"x": xy[0] - (await pg.evaluate("document.getElementById('map').getBoundingClientRect().left")), "y": xy[1] - (await pg.evaluate("document.getElementById('map').getBoundingClientRect().top"))}); await pg.wait_for_timeout(1500)
      info = await pg.evaluate("[...document.querySelectorAll('#ppInfo div')].map(d=>d.innerText.replace(/\\n/g,': '))"); print(" ", tag, "after:", info)
      want = ["Parcel #: 12-34567.000", "Property address: 817 Sylvan Shores Dr", "City, state ZIP: Wooster, OH 44691", "County: Wayne", "Township: Wooster", "Owner (applicant): Michael J & Sarah Miller", "Acres: 5.20 ac", "Owner's mailing address: PO Box 77, Smithville, OH 44677"]
      check(info == want, f"{tag}: the panel shows the job info the parcel filled in")
      m = await pg.evaluate("({p:__osm.meta.parcel,a:__osm.meta.address,t:__osm.meta.township,c:__osm.meta.client,m:__osm.meta.appAddr})"); print(" ", tag, m)
      check(m == {"p": "12-34567.000", "a": "817 Sylvan Shores Dr", "t": "Wooster", "c": "Michael J & Sarah Miller", "m": "PO Box 77"}, f"{tag}: clicking the parcel fills in the job straight away")
      check(not await pg.evaluate("!!(document.getElementById('ppDone')||document.getElementById('ppSkip'))"), f"{tag}: no Use parcel / Skip buttons")
      if not mob:
        vals = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#jobBody [data-j]')].map(e=>[e.dataset.j,e.value]))")
        check(vals.get("parcel") == "12-34567.000" and vals.get("client") == "Michael J & Sarah Miller" and await pg.evaluate("document.querySelector('#jobBody [data-j=\"parcel\"]').classList.contains('sug')"), "desktop: the Job info boxes beside it fill in (orange) as you click")
        check(await pg.is_hidden("#jobFind") and await pg.is_hidden("#jobDone"), "desktop: no Find parcel / Go to the map buttons (user)")
      else:
        check(await pg.evaluate(topmost("#ppBack")) and await pg.evaluate(topmost("#ppInfo")), "phone: Done and the filled-in info are visible")
      await pg.screenshot(path=f"/home/claude/shots/ppcard_filled_{tag}.png")
      if mob:
        await tap("#ppBack"); await pg.wait_for_selector("#jobDlg:not([hidden])"); await pg.wait_for_timeout(300)
        check(await pg.is_hidden("#ppCard"), f"{tag}: Done leaves Job info")
      if not mob:
        await pg.click('#oTop [data-mode="map"]'); await pg.wait_for_timeout(300)
        check(await pg.is_hidden("#ppCard") and not await pg.evaluate("document.getElementById('ppSlot').contains(document.querySelector('.search'))") and await pg.evaluate(topmost("#oJob")), "desktop: on the Map tab the panel is gone and the search is back on the map")
        print("  map tab:", await pg.evaluate("[document.body.dataset.mode, document.getElementById('jobDlg').hidden, getComputedStyle(document.getElementById('sheet')).display, document.getElementById('sheet').offsetParent && 1]"))
        check(await pg.is_hidden("#jobDlg") and await pg.evaluate("getComputedStyle(document.getElementById('sheet')).display!=='none'"), "desktop: the Map tab shows the list instead")
        await pg.click('#oTop [data-mode="job"]'); await pg.wait_for_timeout(300)
        check(not await pg.is_hidden("#jobDlg") and await pg.is_hidden("#ppCard") and await pg.inner_text("#jobEdit") == "Edit parcels" and await pg.evaluate(topmost("#jobEdit")), "desktop: back on Job info the fields are there, parcels locked, with a visible Edit parcels button")
        await pg.click("#jobEdit"); await pg.wait_for_timeout(300)
        check(not await pg.is_hidden("#ppCard") and await pg.evaluate("__osm.tool") == "parcel" and await pg.inner_text("#jobEdit") == "Lock parcels", "desktop: Edit parcels lets you pick parcels (button now says Lock parcels)")
        await pg.click("#jobEdit"); await pg.wait_for_timeout(300)
        check(await pg.is_hidden("#ppCard") and await pg.evaluate("__osm.tool") != "parcel" and not await pg.is_hidden("#jobDlg"), "desktop: Lock parcels locks them in; Job info stays")
        lab = await pg.evaluate("(()=>{const f=document.querySelector('#jobBody [data-j=\"address\"]').closest('.fl');const a=f.firstElementChild.getBoundingClientRect(),b=f.querySelector('input').getBoundingClientRect();return [Math.round(a.top+a.height/2),Math.round(b.top+b.height/2),a.right<=b.left]})()")
        check(abs(lab[0]-lab[1]) <= 3 and lab[2], "desktop: each label sits on the same line as its box (user)")
        fit = await pg.evaluate("(()=>{const d=document.querySelector('#jobDlg .dbox');return [d.scrollHeight,d.clientHeight]})()"); print("  job info content / room:", fit)
        check(fit[0] <= fit[1] + 1, "desktop: Job info fits without scrolling (user)")
        check(await pg.evaluate(topmost("#q")), "desktop: the map search isn't covered by the Job info column")
        await pg.click("#oAll"); await pg.wait_for_timeout(300)
        check(await pg.is_hidden("#jobDlg") and await pg.evaluate(topmost("#jsAll")), "desktop: All jobs closes the Job info column (nothing left on top)")
        await pg.click("#jsCt"); await pg.wait_for_selector("#ctDlg:not([hidden])"); await pg.wait_for_timeout(200)
        cr = await pg.evaluate("(()=>{const r=document.querySelector('#ctDlg .dbox').getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width)]})()"); print("  contacts drawer (left, top, width):", cr)
        check(cr[0] >= 238 and cr[1] == 0 and cr[2] <= 400 and await pg.evaluate(topmost("#jsAll")), "desktop: Contacts opens beside the sidebar, normal width")
        check(not await pg.evaluate("!!document.getElementById('ceRoles')"), "no contact roles anywhere")
        on = lambda: pg.evaluate("[...document.querySelectorAll('#jpSide .jpsnav button.on')].map(b=>b.id)")
        check(await on() == ["jsCt"], "desktop: the sidebar highlights Contacts while it's open")
        await pg.click("#jsSet"); await pg.wait_for_timeout(250)
        check(await on() == ["jsSet"] and await pg.is_hidden("#ctDlg") and not await pg.is_hidden("#profDlg"), "desktop: Settings replaces Contacts and is highlighted")
        await pg.click("#jsAll"); await pg.wait_for_timeout(250)
        check(await on() == ["jsAll"] and await pg.is_hidden("#profDlg"), "desktop: All jobs closes Settings and is highlighted")
        await pg.click("#jsCt"); await pg.wait_for_selector("#ctDlg:not([hidden])")
        await pg.click("#ctX")
      print(" ", tag, "errors", errs)
      if errs: fails.append(tag + " errors")
      await ctx.close()
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
