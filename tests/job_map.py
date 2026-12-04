# Job Map (user, 2026-12-04): Jobs page → Job Map (side menu under All Jobs; phones: the map button). A pin per job — at its test hole, parcel,
# or address (looked up) — coloured by not visited / in progress / completed; Not visited yet shows by default, Completed / All by toggle.
# Tap pins to pick stops in order → "Open route in Google Maps" (directions link through them; split past 10 stops); Open job opens it.
import asyncio, base64, json
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; opened = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      async def tile(route): await route.fulfill(status=200, body=PNG, headers={"content-type": "image/png", "access-control-allow-origin": "*"})
      async def addr(route): await route.fulfill(status=200, body=json.dumps({"features": [{"attributes": {"addr_num": 50, "str_name": "MAIN", "str_type": "ST", "usps_city": "ORRVILLE", "zip": "44667"}, "geometry": {"x": -81.76, "y": 40.84}}]}), headers={"content-type": "application/json", "access-control-allow-origin": "*"})
      await ctx.route("https://tile.openstreetmap.org/**", tile); await ctx.route("https://maps.ohio.gov/image/**", tile)
      await ctx.route("https://maps.ohio.gov/arcgis/rest/services/Hosted/Ohio_Statewide_LBRS_Address_Points/**", addr)
      await ctx.grant_permissions(["geolocation"]); await ctx.set_geolocation({"latitude": 40.82, "longitude": -81.83})
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("window.open = u => { window.__opened = u; return null; }")
      # four jobs: two not visited (one by address only, one with a parcel), one in progress (test hole), one completed
      await pg.evaluate("""(async()=>{const mk=async(name,fn)=>{startBlankJob();Object.assign(__osm.meta,{name});fn();__osm.commit(__osm.snap());await __osm.jobsSave();};
        await mk('Addr Job',()=>{Object.assign(__osm.meta,{address:'50 Main St',address2:'Orrville, OH 44667'});});
        await mk('Parcel Job',()=>{const c=__osm.toMerc(-81.90,40.80),h=50,ring=[[c[0]-h,c[1]-h],[c[0]+h,c[1]-h],[c[0]+h,c[1]+h],[c[0]-h,c[1]+h],[c[0]-h,c[1]-h]];__osm.selected.set('PX',{id:'PX',a:{},rings:[ring],bb:bbox([ring]),c});});
        await mk('Hole Job',()=>{__osm.addPin(__osm.toMerc(-81.95,40.79),'TH 1','hole');});
        await mk('Done Job',()=>{__osm.addPin(__osm.toMerc(-82.00,40.75),'TH 1','hole');__osm.meta.report={state:'signed',rev:1,at:Date.now(),versions:[{rev:1,at:Date.now()}]};});})()""")
      await pg.evaluate("[...document.querySelectorAll('.bigback,#topJobs')].find(b=>b.offsetParent).click()"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(300)
      side = await pg.evaluate("!!document.getElementById('jsMap').offsetParent")
      if side:
        order = await pg.evaluate("[...document.querySelectorAll('.jpsnav>button')].map(b=>b.textContent.trim())")
        check(order[:2] == ["All Jobs", "Job Map"], f"{tag}: Job Map sits under All Jobs in the side menu ({order})")
      else: check(await pg.evaluate(f"({VIS})(document.getElementById('jobsMap'))"), f"{tag}: phone: a visible Job Map button")
      await pg.evaluate("(document.getElementById('jsMap').offsetParent?document.getElementById('jsMap'):document.getElementById('jobsMap')).click()"); await pg.wait_for_selector("#jmDlg:not([hidden])"); await pg.wait_for_timeout(1500)
      me = await pg.evaluate("(()=>{const d=document.querySelector('#jmPins .jmme');if(!d)return null;const r=d.getBoundingClientRect(),m=document.getElementById('jmMap').getBoundingClientRect();return r.left>m.left&&r.right<m.right&&r.top>m.top&&r.bottom<m.bottom})()")
      check(me is True, f"{tag}: a blue dot shows where you are")
      pins = lambda: pg.evaluate("[...document.querySelectorAll('#jmPins .jpin')].map(p=>p.getAttribute('aria-label'))")
      ps = await pins(); print("  default pins:", ps)
      check(sorted(x.split(" — ")[0] for x in ps) == ["Addr Job", "Parcel Job"] and all("Not visited yet" in x for x in ps), f"{tag}: Not visited yet by default — at the parcel and at the address found")
      check(await pg.evaluate("document.querySelector('#jmShow input[value=todo]').checked"), f"{tag}: the Not visited yet switch is on")
      box = await pg.evaluate("(()=>{const d=document.querySelector('#jmDlg .dbox').getBoundingClientRect();return [d.right,d.bottom]})()")
      check(box[0] >= W - 1 and box[1] >= H - 1 and await pg.evaluate(f"({VIS})(document.getElementById('jmX'))"), f"{tag}: a full page with Done visible")
      dbg = await pg.evaluate("[...document.querySelectorAll('#jmPins .jpin')].map(p=>{const r=p.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [Math.round(r.left),Math.round(r.top),t&&(t.id||t.className||t.tagName)]})")
      check(all([await pg.evaluate(f"({VIS})(document.querySelector('#jmPins .jpin:nth-of-type({i})'))") for i in (1, 2)]), f"{tag}: both pins on screen and on top {dbg}")
      await pg.evaluate("document.querySelector('#jmShow input[value=done]').click()"); await pg.wait_for_timeout(300)
      ps = await pins(); check(len(ps) == 1 and ps[0].startswith("Done Job") and "Completed" in ps[0], f"{tag}: Completed shows only the completed job ({ps})")
      await pg.evaluate("document.querySelector('#jmShow input[value=all]').click()"); await pg.wait_for_timeout(300)
      ps = await pins(); cols = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#jmPins .jpin')].map(p=>[p.getAttribute('aria-label').split(' — ')[0],p.querySelector('path').getAttribute('fill')]))")
      check(len(ps) == 4 and len(set(cols.values())) == 3, f"{tag}: All shows the four, three pin colours ({cols})")
      await pg.screenshot(path=f"/home/claude/shots/jobmap_{tag.replace(' ', '_')}.png")
      # pick a route: tap Hole Job then Addr Job
      for name in ["Hole Job", "Addr Job"]:
        xy = await pg.evaluate(f"(()=>{{const p=[...document.querySelectorAll('#jmPins .jpin')].find(p=>p.getAttribute('aria-label').startsWith('{name}'));const r=p.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height*0.35]}})()")
        await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(250)
      stops = await pg.evaluate("[...document.querySelectorAll('.jmstops .jmn')].map(e=>e.textContent)")
      check(stops == ["Hole Job", "Addr Job"], f"{tag}: tapped pins become numbered stops in order ({stops})")
      side = await pg.evaluate("(()=>{const c=document.querySelector('#jmFoot .jmcard').getBoundingClientRect(),m=document.getElementById('jmMap').getBoundingClientRect();return [Math.round(c.width),Math.round(c.left-m.left),Math.round(m.bottom-c.bottom),Math.round(document.querySelector('.jmstops li').getBoundingClientRect().height)]})()")
      check(side[0] >= 250 and side[1] <= 20 and side[2] <= 40 and side[3] >= 32, f"{tag}: the route list pops up in the bottom-left corner, larger ({side})")
      go = await pg.evaluate("[...document.querySelectorAll('[data-jroute]')].map(b=>b.textContent)")
      check(go == ["Open in Google Maps"] and await pg.evaluate(f"({VIS})(document.querySelector('[data-jroute]'))"), f"{tag}: one visible Open route in Google Maps button")
      await pg.evaluate("document.querySelector('[data-jroute]').click()"); u = await pg.evaluate("window.__opened"); q = parse_qs(urlparse(u).query); print("  ", u)
      check(u.startswith("https://www.google.com/maps/dir/?api=1") and q.get("destination") == ["40.840000,-81.760000"] and q.get("waypoints") == ["40.790000,-81.950000"] and "origin" not in q, f"{tag}: the link goes from where you are through the stops in order")
      await pg.screenshot(path=f"/home/claude/shots/jobmap_route_{tag.replace(' ', '_')}.png")
      # more than 10 stops split into routes
      await pg.evaluate("(()=>{const jm=__osm.jm,j=jm.jobs[0];for(let i=0;i<12;i++){jm.jobs.push({...j,id:'x'+i,name:'X'+i,at:{lat:40+i/100,lon:-82}});jm.sel.push('x'+i);}jmFoot();})()")
      r2 = await pg.evaluate("[...document.querySelectorAll('[data-jroute]')].map(b=>b.textContent)"); print("  ", r2)
      u2 = await pg.evaluate("jmRouteURL(1)"); q2 = parse_qs(urlparse(u2).query)
      check(len(r2) == 2 and "origin" in q2, f"{tag}: 14 stops make two routes, the second starting at stop 10")
      await pg.evaluate("(()=>{const jm=__osm.jm;jm.sel=[];jm.jobs=jm.jobs.filter(j=>!String(j.id).startsWith('x'));jmFoot();jmDraw();})()")
      check(not await pg.evaluate("!!document.querySelector('[data-jopen]')"), f"{tag}: no Open job button")
      check("OpenStreetMap" in await pg.inner_text("#jmAttr"), f"{tag}: the street map is OpenStreetMap's, credited")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
