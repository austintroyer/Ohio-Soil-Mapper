# Soil labels (user, 2026-12-04): no pop-up for a tap anywhere in a soil area; a tap on a soil's label opens a box in the middle of the
# screen with the full description from the soil survey (faked here), in every stage.
import asyncio, json, math
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
RE = 6378137
def ll(x, y): return (x/RE*180/math.pi, (2*math.atan(math.exp(y/RE))-math.pi/2)*180/math.pi)
cx, cy = -9103000, 4987000
def poly(pts): return "POLYGON((" + ", ".join(f"{a} {b}" for a, b in [ll(x, y) for x, y in pts + [pts[0]]]) + "))"
P1 = [(cx-300, cy-200), (cx+300, cy-200), (cx+300, cy+200), (cx-300, cy+200)]
ROWS = [["101", "To", "Tioga loam, occasionally flooded", "Well drained", "5", poly(P1)]]
H = {"Access-Control-Allow-Origin": "*"}
def table(cols, rows): return {"Table": [cols] + rows}
async def sda(route):
  q = json.loads(route.request.post_data)["query"]
  if "mupolygongeo.STIntersects" in q: body = {"Table": ROWS}
  elif "muaggatt" in q: body = table(["mukey","musym","muname","slopegraddcp","drclassdcd","hydclprs","hydgrpdcd","flodfreqdcd","pondfreqprs","wtdepannmin","brockdepmin","areaname"], [["2216974","To","Tioga loam, occasionally flooded","1","Well drained","5","A","Occasional","0","137",None,"Wayne County, Ohio"]])
  elif "ruledepth = 0" in q: body = table(["compname","comppct_r","interphrc"], [["Tioga","90","Very limited"]])
  elif "ruledepth <> 0" in q: body = table(["compname","interphrc","interphr"], [["Tioga","Flooding","1"], ["Tioga","Seepage, bottom layer","1"], ["Tioga","Depth to saturated zone","0.838"]])
  else: body = table(["compname","comppct_r","majcompflag","slope_l","slope_h","taxclname","drainagecl","hydricrating","geomdesc","pm","restr"],
                     [["Tioga","90","Yes","0","2","Coarse-loamy, mixed, mesic Dystric Fluventic Eutrochrepts","Well drained","No","flood plains","alluvium",None],["Melvin","5","No ",None,None,None,None,"Yes","flood plains","alluvium",None]])
  await route.fulfill(body=json.dumps(body), content_type="application/json", headers=H)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, Hh in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": Hh}, is_mobile=True, has_touch=True); await ctx.route("**/tabular/post.rest", sda)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(800)
      await pg.evaluate("document.getElementById('L_soils').checked = true; document.getElementById('L_soils').dispatchEvent(new Event('change'))")
      for m in ["map", "evaluate"]:
        await pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
        mx = (W + 424)/2 if W >= 820 else W/2
        await pg.evaluate(f"(()=>{{const z=18,res=156543.03392804097/Math.pow(2,z);__osm.view={{cx:{cx}-({mx}-innerWidth/2)*res,cy:{cy}-({Hh*0.5}-innerHeight/2)*res*0,z}}}})()"); await pg.wait_for_timeout(2500)
        lab = await pg.evaluate(f"(()=>{{const r=156543.03392804097/Math.pow(2,__osm.view.z);return null}})()")
        # tap inside the soil area but away from its label: nothing
        await pg.touchscreen.tap(mx + 120, Hh*0.5 + 120); await pg.wait_for_timeout(500)
        check(await pg.is_hidden("#soilDlg"), f"{tag} {m}: a tap in the soil area (not on the label) opens nothing")
        # the label: where it's drawn (kept off the middle of the screen since 2026-12-04)
        sxy = await pg.evaluate("(()=>{const s=[...__osm.store.soils.values()].find(s=>s.vlab);return s?__osm.scr(s.vlab[0],s.vlab[1]):[0,0]})()")
        await pg.touchscreen.tap(sxy[0], sxy[1]); await pg.wait_for_timeout(1200)
        opened = not await pg.is_hidden("#soilDlg")
        check(opened, f"{tag} {m}: a tap on the soil label opens its description")
        if opened:
          txt = await pg.inner_text("#soilDlg")
          r = await pg.evaluate("(()=>{const b=document.querySelector('#soilDlg .dbox').getBoundingClientRect();return [Math.round(b.left+b.width/2-innerWidth/2),Math.round(b.top+b.height/2-innerHeight/2),Math.round(b.bottom),innerHeight]})()")
          check(abs(r[0]) < 4 and abs(r[1]) < 40 and r[2] <= r[3], f"{tag} {m}: in the middle of the screen, fully on it ({r})")
          fit = await pg.evaluate("(()=>{const b=document.querySelector('#soilDlg .dbox');return [b.scrollHeight,b.clientHeight]})()")
          check(fit[0] <= fit[1] + 1, f"{tag} {m}: the whole description fits — no scrolling ({fit})")
          for want in ["Tioga loam, occasionally flooded", "Wayne County, Ohio", "0–2%", "Well drained", "Occasional", "54 in.", "Below 80 in.", "Very limited", "Flooding", "Melvin 5%", "alluvium"]:
            if want not in txt: check(False, f"{tag} {m}: description has '{want}'")
          await pg.screenshot(path=f"/tmp/shots/soilinfo_{tag.replace(' ','_')}_{m}.png")
          await pg.tap("#siX"); await pg.wait_for_timeout(200); check(await pg.is_hidden("#soilDlg"), f"{tag} {m}: ✕ closes it")
          # a label near the edge of the screen (outside where the box opens): it used to flash and close (user)
          await pg.evaluate(f"(()=>{{const v=__osm.view,res=156543.03392804097/Math.pow(2,v.z),s=__osm.scr({cx},{cy});__osm.view={{...v,cx:v.cx+(s[0]-({mx}))*res*0, cy:v.cy-(s[1]-{Hh}*0.93)*res}}}})()"); await pg.wait_for_timeout(1500)
          sxy = await pg.evaluate(f"__osm.scr({cx},{cy})")
          if await pg.evaluate(f"document.elementFromPoint({sxy[0]},{sxy[1]})?.tagName") == "CANVAS":
            await pg.touchscreen.tap(sxy[0], sxy[1]); await pg.wait_for_timeout(900)
            check(not await pg.is_hidden("#soilDlg"), f"{tag} {m}: a label near the bottom edge opens and stays open")
            await pg.tap("#siX"); await pg.wait_for_timeout(200)
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
