# Automatic offline aerials (user, 2026-12-04): a job with a subject parcel keeps the aerial of the parcel + 600 ft around it (zoom 15–19),
# saved quietly with signal; only the 50 most recent jobs keep theirs; a signed job's are kept a week, then cleared; pictures another job uses stay.
import asyncio, base64
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e))); hits = []
    async def tile(route):
      hits.append(route.request.url); await route.fulfill(status=200, body=PNG, headers={"content-type": "image/png", "access-control-allow-origin": "*"})
    await ctx.route("https://maps.ohio.gov/image/**", tile)
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); caches.delete('osm-offline-tiles')"); await pg.reload(); await pg.wait_for_timeout(1500)
    # a 100 m square parcel near Wooster as the job's subject
    await pg.evaluate("""(()=>{const c=__osm.toMerc(-81.95,40.79),h=65;const ring=[[c[0]-h,c[1]-h],[c[0]+h,c[1]-h],[c[0]+h,c[1]+h],[c[0]-h,c[1]+h],[c[0]-h,c[1]-h]];
      const b=__osm.snap();__osm.selected.set('P1',{id:'P1',a:{LocalParcelID:'00-001'},rings:[ring],bb:bbox([ring]),c});__osm.meta.jobId='jobA';__osm.commit(b);})()""")
    await pg.wait_for_function("!!JSON.parse(localStorage.getItem('osm1-offauto')||'{}').jobA", timeout=60000)
    idx = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-offauto'))"); n = len(idx["jobA"]["t"])
    kept = await pg.evaluate("caches.open('osm-offline-tiles').then(c=>c.keys()).then(k=>k.length)")
    zs = sorted({int(t.split('/')[0]) for t in idx["jobA"]["t"]}); print("  tiles:", n, "kept:", kept, "zooms:", zs)
    check(zs == [15, 16, 17, 18, 19] and 60 < n < 400 and kept == n, "the parcel + 600 ft aerial is saved at zoom 15–19 (quietly, no dialog)")
    check(await pg.evaluate("document.getElementById('offDlg').hidden"), "nothing pops up while it saves")
    check(all("maps.ohio.gov/image" in h for h in hits), "only aerial pictures are fetched for it")
    # 600 ft: the saved zoom-19 area reaches ~183 m past the parcel edge, not much more
    ext = await pg.evaluate("""(()=>{const t=JSON.parse(localStorage.getItem('osm1-offauto')).jobA.t.filter(s=>s.startsWith('19/')).map(s=>s.split('/').map(Number));
      const xs=t.map(a=>a[2]),ts=2*20037508.342789244/2**19,minx=Math.min(...xs)*ts-20037508.342789244,c=__osm.toMerc(-81.95,40.79);return Math.round((c[0]-65-minx)*Math.cos(40.79*Math.PI/180))})()""")
    check(180 <= ext <= 240, f"the buffer is about 600 ft (183 m) on the ground: {ext} m to the saved area's edge")
    h0 = len(hits); await pg.evaluate("__osm.commit(__osm.snap())"); await pg.wait_for_timeout(5500)
    check(len(hits) == h0, "opening it again doesn't download it again")
    # signed: kept for a week, then cleared; pictures another kept job uses stay
    await pg.evaluate("(()=>{const o=JSON.parse(localStorage.getItem('osm1-offauto'));o.jobB={...o.jobA,at:Date.now()-1000};localStorage.setItem('osm1-offauto',JSON.stringify(o));})()")
    await pg.evaluate("__osm.meta.report={state:'signed',rev:1,at:Date.now(),versions:[{rev:1,at:Date.now()}]}; __osm.offAuto()"); await pg.wait_for_timeout(800)
    check("jobA" in await pg.evaluate("JSON.parse(localStorage.getItem('osm1-offauto'))"), "just signed: still kept for offline")
    await pg.evaluate("__osm.meta.report.at=Date.now()-8*864e5; __osm.offAuto()"); await pg.wait_for_timeout(800)
    idx = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-offauto'))")
    kept = await pg.evaluate("caches.open('osm-offline-tiles').then(c=>c.keys()).then(k=>k.length)")
    check("jobA" not in idx and kept == n, "a week after signing it's cleared; pictures another kept job uses stay")
    await pg.evaluate("__osm.offDrop('jobB')"); await pg.wait_for_timeout(800)
    kept = await pg.evaluate("caches.open('osm-offline-tiles').then(c=>c.keys()).then(k=>k.length)")
    check(kept == 0, f"once no job needs them, the pictures are deleted ({kept} left)")
    # only the 50 most recent jobs keep theirs
    await pg.evaluate("""(()=>{const o={};for(let i=0;i<52;i++)o['j'+i]={at:Date.now()-i*60000,s:'current',k:'x'+i,t:['19/'+(200000+i)+'/1']};localStorage.setItem('osm1-offauto',JSON.stringify(o));})()""")
    await pg.evaluate("caches.open('osm-offline-tiles').then(async c=>{for(let i=0;i<52;i++)await c.put('https://maps.ohio.gov/image/rest/services/osip_most_current_cache/MapServer/tile/19/'+(200000+i)+'/1',new Response('x'))})")
    await pg.evaluate("__osm.offPrune()"); await pg.wait_for_timeout(1500)
    idx = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('osm1-offauto')))"); kept = await pg.evaluate("caches.open('osm-offline-tiles').then(c=>c.keys()).then(k=>k.length)")
    check(len(idx) == 50 and "j50" not in idx and "j51" not in idx and "j0" in idx and kept == 50, f"only the 50 most recent jobs keep theirs ({len(idx)} jobs, {kept} pictures)")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
