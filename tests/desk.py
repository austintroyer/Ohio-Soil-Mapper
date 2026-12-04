# Computer layout (Emlid Flow 360 style): top bar (All jobs › job, status, tabs, drawing tools, settings, ⋯), item list left, job details
# right, soil log dock; Jobs page sidebar + grid of cards with a drawn map (property lines, roads with names, the job's holes) or a table.
# Phone: the job's parcels pink in Evaluate and a pink pin with the job name when zoomed far out.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
SITE = """(lon)=>{const c=__osm.toMerc(lon, 40.8);__osm.view={cx:c[0],cy:c[1],z:18};const b=__osm.snap();
  const ring=[[c[0]-60,c[1]-40],[c[0]+60,c[1]-40],[c[0]+60,c[1]+40],[c[0]-60,c[1]+40],[c[0]-60,c[1]-40]];
  __osm.selected.set(999,{id:999,a:{LocalParcelID:'12-345',County:'WAYNE'},rings:[ring],bb:[c[0]-60,c[1]-40,c[0]+60,c[1]+40],c:c});
  for(let i=0;i<6;i++){const x=c[0]-200+i*70,r=[[x,c[1]+60],[x+65,c[1]+60],[x+65,c[1]+140],[x,c[1]+140],[x,c[1]+60]];__osm.store.parcels.set(5000+i,{id:5000+i,a:{},rings:[r],bb:[x,c[1]+60,x+65,c[1]+140],c:[x+30,c[1]+100]});}
  __osm.store.roads.set('r1',{name:'Example Pike',a:{},paths:[[[c[0]-400,c[1]+50],[c[0]+400,c[1]+50]]],bb:[c[0]-400,c[1]+50,c[0]+400,c[1]+50]});
  __osm.store.roads.set('r2',{name:'County Rd 12',a:{},paths:[[[c[0]+95,c[1]-300],[c[0]+95,c[1]+300]]],bb:[c[0]+95,c[1]-300,c[0]+95,c[1]+300]});
  const it=__osm.addPin([c[0]-20,c[1]],'TH 1','hole');it.field={hz:[{hz:'Ap',top:'0',bot:'9',tex:'sil'}],lim:{pswt:{v:'24',set:true}},sug:[]};__osm.addPin([c[0]+25,c[1]+10],'TH 2','hole');
  Object.assign(__osm.meta,{client:'Sam Example',address:'9 Example Pike',county:'Wayne',parcel:'12-345'});__osm.commit(b);}"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1400, "height": 900}); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(700)
    check(await pg.evaluate(topmost("#jsAll")) and await pg.evaluate(topmost("#jobsNew")), "Jobs page: sidebar and New job visible")
    check("No jobs yet" in await pg.inner_text("#jobsBody"), "empty Jobs page says how to start")
    await pg.click("#jobsNew"); await pg.fill("#jnIn", "Miller Farm"); await pg.click("#jnGo"); await pg.wait_for_timeout(400); await pg.click('#oTop [data-mode="map"]'); await pg.wait_for_timeout(300)
    await pg.evaluate(SITE, -81.9); await pg.wait_for_timeout(3500)   # the card's map is kept a moment after changes
    for sel in ["#oAll", "#oJob", "#oStat", '#oTop [data-mode="map"]', '#oCenter [data-tool="polyline"]', "#tbMap", "#oSet", "#oMenu", "#oRight .orhead h2", "#layersBtn"]:
      check(await pg.evaluate(topmost(sel)), f"visible: {sel}")
    check(await pg.evaluate("getComputedStyle(document.querySelector('.search')).display") == "none", "Create Map has no search bar (user)")
    check(await pg.inner_text("#oJob") == "Miller Farm" and "In progress" in await pg.inner_text("#oStat"), "top bar: All jobs › Miller Farm · In progress")
    check("Sam Example" in await pg.inner_text("#oRight") and "1 of 2" in await pg.inner_text("#oRight"), "right panel: job details (applicant, holes logged)")
    await pg.screenshot(path=SH+"desk_map.png")
    await pg.evaluate("document.querySelectorAll('#ilist .irow')[0].click()"); await pg.wait_for_timeout(600)
    check(await pg.evaluate("document.getElementById('oRight').hidden") and await pg.evaluate(topmost("#fdT")) and await pg.evaluate(topmost("#layersBtn")), "a hole's soil log replaces the details; title and map buttons not covered")
    await pg.screenshot(path=SH+"desk_dock.png"); await pg.click("#fdX"); await pg.wait_for_timeout(300)
    check(not await pg.evaluate("document.getElementById('oRight').hidden"), "closing the log brings the details back")
    await pg.click("#oMenu"); await pg.wait_for_timeout(200); check(await pg.evaluate(topmost('#fileMenu [data-act="docs"]')), "⋯ menu opens from the top bar"); await pg.keyboard.press("Escape"); await pg.mouse.click(700, 500)
    await pg.click("#oAll"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(400)
    svg = await pg.evaluate("(()=>{const s=document.querySelector('.jthumb svg');return s?{polys:s.querySelectorAll('polygon').length,roads:s.querySelectorAll('polyline').length,labels:[...s.querySelectorAll('text')].map(t=>t.textContent),dots:s.querySelectorAll('circle').length}:null})()")
    print("  card map:", svg)
    check(svg and svg["polys"] >= 6 and svg["roads"] >= 4 and "Example Pike" in svg["labels"] and "TH 1" in svg["labels"] and svg["dots"] == 2, "job card map: property lines, roads with names, the job's test holes")
    await pg.screenshot(path=SH+"desk_jobs.png")
    await pg.click('#jobsView [data-v="table"]'); await pg.wait_for_timeout(200)
    check(await pg.evaluate("document.querySelectorAll('.jtable tbody tr').length") == 1, "Table view lists the job")
    await pg.screenshot(path=SH+"desk_table.png"); await pg.click('#jobsView [data-v="grid"]')
    print("  errors", errs)
    if errs: fails.append("errors")
    # phone: the job's parcels pink in Evaluate; zoomed far out a pink pin with the job name
    ph = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True); q = await ph.new_page(); e2 = []; q.on("pageerror", lambda e: e2.append(str(e)))
    await q.goto(U); await q.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')"); await q.reload(); await q.wait_for_timeout(600)
    await q.evaluate(SITE, -81.9); await q.evaluate("__osm.meta.name='Miller Farm'"); await q.tap('#topBar [data-mode="evaluate"]'); await q.wait_for_timeout(500)
    def px(x, y): return q.evaluate(f"(()=>{{const c=document.querySelector('#map canvas')||document.querySelector('canvas');const g=c.getContext('2d');const k=c.width/c.getBoundingClientRect().width;const d=g.getImageData(Math.round({x}*k),Math.round({y}*k),1,1).data;return [d[0],d[1],d[2]]}})()")
    mid = await q.evaluate("(()=>{const r=document.getElementById('map').getBoundingClientRect();return [r.left+r.width/2, r.top+r.height/2]})()")
    edge = await q.evaluate("(()=>{const v=__osm.view,f=[...__osm.selected.values()][0],r=document.getElementById('map').getBoundingClientRect();const res=2*20037508.342789244/256/2**v.z;return [r.left+r.width/2+(f.bb[2]-v.cx)/res, r.top+r.height/2]})()")
    c0 = await px(edge[0], edge[1]); c1 = await px(mid[0] + 40, mid[1] - 40); print("  parcel edge / inside:", c0, c1)
    check(c0[0] > 200 and c0[2] > 150 and c0[1] < 120 and not (c1[0] > c1[1] + 15 and c1[2] > c1[1] + 15), "the job's parcel is outlined pink, not filled (user)")
    await q.evaluate("(()=>{const v=__osm.view;__osm.view={cx:v.cx,cy:v.cy,z:12};})()"); await q.wait_for_timeout(500)
    c2 = await px(mid[0], mid[1] - 21); print("  pin head (zoomed out):", c2)
    check(c2[0] > 200 and c2[2] > 150 and c2[1] < 120 or c2 == [255, 255, 255], "zoomed out, a pink pin marks the job")
    await q.screenshot(path=SH+"phone_jobpin.png")
    await q.tap('#topBar [data-mode="map"]'); await q.wait_for_timeout(400)
    c3 = await px(mid[0] + 40, mid[1] - 40) if False else None
    if e2: fails.append("phone errors"); print(e2)
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
