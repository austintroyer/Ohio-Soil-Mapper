# Type-ahead: needs `node tests/devserver.mjs 8787 /tmp/x.db` with a FAKE index loaded:
#   FAKE=1 SITE=http://localhost:8787 TOKEN=test:index node tools/index/build.mjs
import asyncio, json, math, urllib.parse
from playwright.async_api import async_playwright
R = 6378137.0
def merc(lon, lat): return [math.radians(lon)*R, math.log(math.tan(math.pi/4 + math.radians(lat)/2))*R]
X0, Y0 = merc(-81.9, 40.8); S = 120.0
RING = [[X0, Y0], [X0+S, Y0], [X0+S, Y0+S], [X0, Y0+S], [X0, Y0]]
async def q(route):
  u = route.request.url; d = dict(urllib.parse.parse_qsl(route.request.post_data or "")); body = {"features": []}
  if "Pacels" in u:
    w = d.get("where", ""); pin = (w.split("LocalParcelID = '")[1].split("'")[0]) if "LocalParcelID = '" in w else f"04-{int(d['objectIds']) - 5000:05d}.000" if "objectIds" in d else "04-00135.000"
    a = {"OBJECTID": 5000 + int(pin[3:8]) if pin[3:8].isdigit() else 5000, "County": "Wayne", "LocalParcelID": pin, "SitusAddressAll": "135  SHIFFERLY RD  NORTH LAWRENCE 44666", "LandArea": 2}
    body = {"features": [{"attributes": a, "geometry": {"rings": [RING]}}]}
  await route.fulfill(body=json.dumps(body), content_type="application/json", headers={"Access-Control-Allow-Origin": "*"})
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("desktop", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=mob, has_touch=mob); await ctx.route("**/query*", q)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8787/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(600)
      await pg.evaluate("setMode('job')"); await pg.wait_for_timeout(400); await pg.evaluate("innerWidth < 820 && document.getElementById('jobEdit') && document.getElementById('jobEdit').click()"); await pg.wait_for_timeout(400)   # the parcel search lives in Job info now (not in Evaluate / Create Map)
      await pg.evaluate("document.getElementById('searchBtn').click()"); await pg.wait_for_timeout(200)
      async def typ(text, wait=900):
        await pg.evaluate("document.body.classList.contains('searching') || document.getElementById('searchBtn').click()"); await pg.wait_for_timeout(150)
        await pg.fill("#q", ""); await pg.type("#q", text, delay=25); await pg.wait_for_timeout(wait)
        onTop = await pg.evaluate("(()=>{const li=document.querySelector('#results li'); if(!li) return true; const r=li.getBoundingClientRect(); const e=document.elementFromPoint(r.left+40, r.top+r.height/2); return !!(e && e.closest('#results'))})()")
        assert onTop, f"suggestions for {text!r} are covered by something (not visible)"
        return await pg.evaluate("document.getElementById('sres').hidden ? 'hidden' : [document.getElementById('status').textContent || '(no header)', ...[...document.querySelectorAll('#results li')].slice(0,4).map(l=>l.innerText.replace(/\\n/g,' | '))]")
      for t in ["135 shif", "135 shifferly ro", "1234 state route", "04-0001", "troyer st", "steven troyer", "doe m"]:
        print(tag, f"| {t!r} ->", await typ(t))
      await pg.select_option("#county", "Holmes"); print(tag, "| 'troyer st' in Holmes ->", await typ("troyer st"))
      await pg.select_option("#county", ""); r = await typ("135 shif")
      await pg.screenshot(path=f"/home/claude/shots/sug_{tag}.png")
      await pg.evaluate("document.querySelector('#results li button').click()"); await pg.wait_for_timeout(1200)
      print(tag, "| tap address -> picked:", await pg.evaluate("[...__osm.selected.values()].map(f=>f.a.LocalParcelID)"))
      await typ("troyer al"); await pg.evaluate("__osm.selected.clear(); document.querySelector('#results li button').click()"); await pg.wait_for_timeout(1200)
      print(tag, "| tap owner -> picked:", await pg.evaluate("[...__osm.selected.values()].map(f=>f.a.LocalParcelID)"), errs)
      await ctx.close()
    await b.close()
asyncio.run(main())
