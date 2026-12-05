# A soil survey symbol never sits in the middle of the page / screen (user, 2026-12-04): a big soil area whose usual label spot is the
# centre gets its symbol off to the side; a small area wholly in the middle still gets its label; the Job Map's county names aren't affected.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
    # straight checks of the spot-picker on a page-shaped area (1000 × 773 m, like a letter page)
    E = [0, 0, 1000, 773]
    cases = {
      "big square covering the page": [[[-500, -500], [1500, -500], [1500, 1300], [-500, 1300], [-500, -500]]],
      "big area, centre of mass in the middle": [[[100, 100], [900, 100], [900, 680], [100, 680], [100, 100]]],
      "wide band across the middle": [[[-100, 300], [1100, 300], [1100, 470], [-100, 470], [-100, 300]]],
      "tall band down the middle": [[[420, -100], [580, -100], [580, 900], [420, 900], [420, -100]]],
    }
    for name, rings in cases.items():
      p0 = await pg.evaluate("(rg)=>{const bb=[Infinity,Infinity,-Infinity,-Infinity];for(const r of rg)for(const [x,y] of r){bb[0]=Math.min(bb[0],x);bb[1]=Math.min(bb[1],y);bb[2]=Math.max(bb[2],x);bb[3]=Math.max(bb[3],y);}return viewLabelPoint({lab:[500,386],bb,rings:rg},[0,0,1000,773],1)}", rings)
      mid = p0 and 300 < p0[0] < 700 and 232 < p0[1] < 541
      inside = p0 and 40 <= p0[0] <= 960 and 40 <= p0[1] <= 733
      check(p0 and not mid and inside, f"{name}: symbol off the middle, still on the page ({p0 and [round(v) for v in p0]})")
    small = await pg.evaluate("viewLabelPoint({lab:[500,386],bb:[460,360,540,410],rings:[[[460,360],[540,360],[540,410],[460,410],[460,360]]]},[0,0,1000,773],1)")
    check(small and abs(small[0] - 500) < 41 and abs(small[1] - 385) < 26, f"a small area wholly in the middle still gets its symbol in it ({small})")
    cty = await pg.evaluate("viewLabelPoint({lab:[500,386],bb:[-500,-500,1500,1300],rings:[[[-500,-500],[1500,-500],[1500,1300],[-500,1300],[-500,-500]]]},[0,0,1000,773],1,false)")
    check(cty == [500, 386], f"Job Map county names: unchanged ({cty})")
    # on the map itself: a big soil area over the whole screen
    await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
    await pg.evaluate("""(()=>{document.getElementById('L_soils').checked=true;const c=__osm.toMerc(-81.95,40.79);
      addSoil('BIG','BgA','Big silt loam','Somewhat poorly drained','',[[[c[0]-3000,c[1]-3000],[c[0]+3000,c[1]-3000],[c[0]+3000,c[1]+3000],[c[0]-3000,c[1]+3000],[c[0]-3000,c[1]-3000]]]);
      __osm.view={cx:c[0],cy:c[1],z:18};})()"""); await pg.wait_for_timeout(900)
    v = await pg.evaluate("(()=>{const s=__osm.store.soils.get('BIG');if(!s.vlab)return null;const m=document.getElementById('map').getBoundingClientRect();const [x,y]=__osm.scr(s.vlab[0],s.vlab[1]);return [(x-m.left)/m.width,(y-m.top)/m.height]})()")
    await pg.screenshot(path="/home/claude/shots/soil_mid_map.png")
    print(await pg.evaluate("(()=>{const s=document.querySelector('#sheet');const r=s.getBoundingClientRect();return [!!s.offsetParent,r.left,r.right,r.top,r.bottom,getComputedStyle(s).position, document.getElementById('map').getBoundingClientRect().left]})()"))
    cv = await pg.evaluate("[mapCoverLeft(), document.getElementById('map').getBoundingClientRect().width]"); print("   cover:", cv)
    vx = v and (v[0]*cv[1] - cv[0])/(cv[1] - cv[0])   # across the part of the map that shows beside the panel
    check(v and not (0.3 < vx < 0.7 and 0.3 < v[1] < 0.7), f"on the map: a big soil area's symbol isn't in the middle of the visible map ({vx}, {v[1] if v else None})")
    check(v and v[0]*cv[1] > cv[0] + 20, f"on the map: the symbol isn't under the side panel ({v})")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
