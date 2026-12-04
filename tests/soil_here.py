# Evaluate + soil survey on (user, 2026-12-04): a very small tag beside the layers button always shows the soil you're standing in;
# no pop-up on tap in Evaluate. Tablet + phone. Soil service faked (two map units, as tests/soil_layer.py).
import asyncio, json
src = open(__file__.replace("soil_here.py", "soil_layer.py")).read().split("async def main")[0]; ns = {}; exec(src, ns)
from playwright.async_api import async_playwright
cx, cy, rows = ns["cx"], ns["cy"], ns["rows"]; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True)
      async def h(route): await route.fulfill(body=json.dumps({"Table": rows}), content_type="application/json", headers={"Access-Control-Allow-Origin": "*"})
      await ctx.route("**/tabular/post.rest", h)
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-cache')"); await pg.reload(); await pg.wait_for_timeout(700)
      hdr = "#modeBar" if W >= 820 else "#topBar"; await pg.tap(f'{hdr} [data-mode="evaluate"]'); await pg.wait_for_timeout(300)
      await pg.evaluate("document.getElementById('L_soils').checked = true; document.getElementById('L_soils').dispatchEvent(new Event('change'))")
      await pg.evaluate(f"__osm.view = {{cx:{cx - 200}, cy:{cy}, z:17.3}}"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(2500)
      t = await pg.evaluate("(()=>{const e=document.getElementById('soilHere'),l=document.getElementById('layersBtn').getBoundingClientRect(),r=e.getBoundingClientRect();return {hidden:e.hidden,text:e.textContent,gap:Math.round(l.left-r.right),dy:Math.round((r.top+r.height/2)-(l.top+l.height/2)),h:Math.round(r.height),left:Math.round(r.left)}})()"); print(" ", tag, t)
      check(not t["hidden"] and t["text"] == "In Wooster silt loam, 2 to 6 percent slopes (well drained)" and 0 <= t["gap"] <= 12 and abs(t["dy"]) <= 3 and t["h"] <= 80 and t["left"] >= 0, f"{tag}: the tag beside the layers button says In <name> (<drainage>) ({t})")
      # move the GPS dot into the other soil
      await pg.evaluate(f"(()=>{{const o=__osm.view; __osm.view={{cx:{cx + 250}, cy:{cy}, z:17.3}};}})()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(1500)
      t2 = await pg.inner_text("#soilHere"); print("   moved:", t2)
      check(t2.startswith("In Ravenna"), f"{tag}: it changes as you move into another soil")
      x, y = (W + (424 if W >= 820 else 0))/2, H*0.7; await pg.touchscreen.tap(x, y); await pg.wait_for_timeout(300)
      check(await pg.is_hidden("#soilDlg"), f"{tag}: no soil pop-up on a tap away from a soil label")
      await pg.tap(f'{hdr} [data-mode="map"]'); await pg.wait_for_timeout(400)
      check(await pg.is_hidden("#soilHere"), f"{tag}: the tag is only in Evaluate")
      await pg.tap(f'{hdr} [data-mode="evaluate"]'); await pg.wait_for_timeout(400)
      await pg.screenshot(path=f"/home/claude/shots/soil_here_{tag}.png")
      check(not errs, f"{tag}: no errors {errs}"); await ctx.close()
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
