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
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True); await ctx.route("**/query*", q)
    pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-county','Wayne'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(700)
    tests = await pg.evaluate("""[__osm.mailParts('PO BOX 77  SMITHVILLE OH 44677'), __osm.mailParts('4410  EXAMPLE RD  WOOSTER  OH  44691-1234'), __osm.mailParts('UNKNOWN'), __osm.mailParts('  '),
      __osm.mailParts('12  MAIN ST  PITTSBURGH PA 15201'), __osm.ownerName('TROYER STEVEN J'), __osm.ownerName('MILLER MICHAEL J & MILLER SARAH'), __osm.ownerName('SMITH FAMILY TRUST'), __osm.ownerName('ACME FARMS LLC')]""")
    print("  parsing:", tests)
    check(tests[0] == {"street": "PO Box 77", "line2": "Smithville, OH 44677"} and tests[1]["line2"] == "Wooster, OH 44691" and tests[2] is None and tests[3] is None and tests[4]["line2"] == "Pittsburgh, PA 15201", "mailing addresses read only when they look real (incl. out of state)")
    check(tests[5:] == ["Steven J Troyer", "Michael J & Sarah Miller", "Smith Family Trust", "Acme Farms LLC"], "owner names turned around (people) or kept as written (trusts, companies)")
    # new job → find parcel → applicant filled from the owner
    await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Owner job"); await pg.tap("#jnGo"); await pg.wait_for_timeout(500)
    await pg.tap("#jobEdit"); await pg.wait_for_timeout(400)   # Find parcel (phone: shows the map)
    await pg.fill("#q", "817 sylvan"); await pg.press("#q", "Enter"); await pg.wait_for_timeout(1500)
    xy = await pg.evaluate(f"__osm.scr({X0+S/2},{Y0+S/2})"); await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(120); await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(1200)   # the search only zooms; double-tap the parcel to pick it
    await pg.tap("#ppSel"); await pg.wait_for_selector("#jobDlg:not([hidden])"); await pg.wait_for_timeout(400)
    m = await pg.evaluate("({c:__osm.meta.client,a:__osm.meta.appAddr,a2:__osm.meta.appAddr2})"); print("  applicant:", m)
    check(m == {"c": "Michael J & Sarah Miller", "a": "PO Box 77", "a2": "Smithville, OH 44677"}, "applicant name + mailing address filled from the parcel owner")
    labels = await pg.evaluate("[...document.querySelectorAll('#jobBody .fl > span')].map(s=>s.textContent)")
    print("  labels:", labels)
    check(labels == ["County", "Township", "Property address", "", "Lot #", "Applicant name", "Address", "", "Phone #"] and await pg.evaluate("[...document.querySelectorAll('#jobBody h4')].map(h=>h.textContent).join('|')") == "Property|Client information", "Job info is laid out as the user drew it")
    check(await pg.evaluate("document.querySelector('[data-j=\"client\"]').classList.contains('sug')"), "filled values are orange (to check)")
    check(not await pg.evaluate("!!document.getElementById('jobSame')") and "lives at the property" not in await pg.inner_text("#jobBody"), "no 'Applicant lives at the property' checkbox (user)")
    await pg.fill('[data-j="appPhone"]', "330-555-0123"); await pg.evaluate("document.querySelector('[data-cl=\"save\"]').scrollIntoView({block:'center'})")
    await pg.screenshot(path="/home/claude/shots/applicant_phone.png")
    await pg.tap('[data-cl="save"]'); await pg.wait_for_timeout(300)
    cts = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-contacts'))"); print("  saved:", cts)
    check(len(cts) == 1 and cts[0]["addr"] == "PO Box 77" and cts[0]["phone"] == "(330) 555-0123", "Save as client keeps name, address and phone (no role)")
    check(await pg.inner_text('[data-cl="save"]') == "Update client list", "…and the button becomes Update client list")
    await pg.tap("#jobDone"); await pg.wait_for_timeout(300)
    # a repeat customer: new job, pick from Saved clients
    await pg.tap("#topJobs"); await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Repeat job"); await pg.tap("#jnGo"); await pg.wait_for_timeout(400); await pg.wait_for_timeout(300)
    check(not await pg.evaluate("!!document.querySelector('#jobBody [data-cl=\"pick\"], #jobBody [data-rg]')"), "no Saved clients / Pick client / + New buttons (user)")
    await pg.evaluate("document.querySelector('[data-j=\"client\"]').scrollIntoView({block:'center'})"); await pg.tap('#jobBody .clopen'); await pg.wait_for_selector("#clDrop:not([hidden])")
    check(await pg.evaluate("document.activeElement?.dataset?.j !== 'client'") and await pg.evaluate(topmost("#jobBody .clopen")), "the list button opens the list without the keyboard (user, 2026-12-04)")
    opts = await pg.evaluate("[...document.querySelectorAll('#clDrop [data-cid]')].map(b=>b.innerText.replace(/\\n/g,' | '))"); print("  list:", opts)
    check(opts == ["Michael J & Sarah Miller"] and await pg.evaluate(topmost("#clDrop [data-cid]")), "the list shows just the names, right under the box")
    await pg.screenshot(path="/home/claude/shots/pick_client_phone.png")
    await pg.tap("#clDrop [data-cid]"); await pg.wait_for_timeout(400)
    check(await pg.evaluate("!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)"), "picking a client doesn't bring the keyboard up (user, 2026-12-04)")
    m2 = await pg.evaluate("({c:__osm.meta.client,a:__osm.meta.appAddr,a2:__osm.meta.appAddr2,p:__osm.meta.appPhone})"); print("  picked:", m2)
    check(m2 == {"c": "Michael J & Sarah Miller", "a": "PO Box 77", "a2": "Smithville, OH 44677", "p": "(330) 555-0123"} and not await pg.is_hidden("#jobDlg"), "picking the client fills name, address, city, phone")
    # typing the name of a saved client fills the rest
    await pg.tap("#jobDone"); await pg.tap("#topJobs"); await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Typed job"); await pg.tap("#jnGo"); await pg.wait_for_timeout(400); await pg.wait_for_timeout(300)
    await pg.fill('[data-j="client"]', "zzz"); await pg.wait_for_timeout(150)
    check(await pg.is_hidden("#clDrop"), "typing a one-time name that matches no saved client hides the list")
    await pg.fill('[data-j="client"]', "Michael J & Sarah Miller"); await pg.press('[data-j="client"]', "Tab"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("__osm.meta.appPhone") == "(330) 555-0123", "typing a saved client's name fills the rest")
    # the official form keeps its own labels
    print("  errors", errs)
    if errs: fails.append("errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
