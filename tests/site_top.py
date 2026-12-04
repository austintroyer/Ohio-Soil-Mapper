# Soil log (Evaluate, user 2026-12-04): Land use / vegetation, Landform, Position on landform, Percent slope and Shape of slope sit at the top
# of the log, above the horizon table — filled in from the map (ochre) and changed with a tap (dropdown; slope "other…" = small keypad with a dash).
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
TOP = lambda sel: f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.bottom<=innerHeight&&r.right<=innerWidth&&!!t&&(t===e||e.contains(t))}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"evaluate\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(600)
      # as if the map had filled them in
      await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');Object.assign(h.field,{landuse:'cleared former building site',landform:'Upland',position:'Hillslope',slope:'6-15',shape:'Linear'});h.field.sug=['landuse','landform','position','slope','shape'];})()")
      await pg.tap("#logClose"); await pg.wait_for_timeout(300)
      want = (W + 424)/2 if W >= 820 else W/2
      await pg.evaluate(f"(()=>{{const h=__osm.items.find(i=>i.type==='pin'),v=__osm.view,res=156543.03392804097/Math.pow(2,v.z);__osm.view={{...v,cx:h.pts[0][0]-({want}-innerWidth/2)*res,cy:h.pts[0][1]}}}})()"); await pg.wait_for_timeout(400)
      xy = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');return __osm.scr(h.pts[0][0],h.pts[0][1])})()")
      await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(500)
      if await pg.is_hidden("#logDlg") and not await pg.is_hidden("#holePop"): await pg.tap("#hpOpen"); await pg.wait_for_timeout(500)
      check(not await pg.is_hidden("#logDlg"), f"{tag}: soil log open")
      pos = await pg.evaluate("(()=>{const s=document.querySelector('#logBody .sitetop'),t=document.querySelector('#logBody .hzt.fz');return s&&t?[Math.round(s.getBoundingClientRect().top),Math.round(t.getBoundingClientRect().top)]:null})()")
      vals = await pg.evaluate("[...document.querySelectorAll('#logBody .sitetop .sl')].map(l=>l.innerText.replace(/\\s+/g,' ').trim())")
      print("  ", vals)
      check(pos and pos[0] < pos[1], f"{tag}: the site lines are above the horizon table ({pos})")
      check(len(vals) == 6 and not any(v.startswith("Date:") for v in vals) and vals[3].startswith("Method:") and "cleared former building site" in vals[0] and "6-15" in vals[4], f"{tag}: a Method line, no Date line, the rest filled in from the map")
      check(await pg.evaluate("document.querySelectorAll('#logBody .sitetop .sv.sug').length") == 5, f"{tag}: shown as filled-in (ochre)")
      for k in ["landuse", "landform", "position", "slope", "shape"]: check(await pg.evaluate(TOP(f'#logBody [data-st="{k}"]')), f"{tag}: {k} visible")
      await pg.screenshot(path=f"/tmp/shots/sitetop_{tag.replace(' ','_')}.png")
      # change landform from the dropdown
      await pg.tap('#logBody [data-st="landform"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('#pickPop button')].find(b=>b.textContent==='Terrace').click()"); await pg.wait_for_timeout(300)
      check(await pg.inner_text('#logBody [data-st="landform"]') == "Terrace" and not await pg.evaluate("document.querySelector('#logBody [data-st=landform]').classList.contains('sug')"), f"{tag}: Landform changed from the dropdown")
      # slope: other… -> small keypad with a dash
      await pg.tap('#logBody [data-st="slope"]'); await pg.wait_for_timeout(250)
      kp = await pg.evaluate("(()=>{const k=document.getElementById('kpad');return !k.hidden&&!document.getElementById('kpDash').hidden&&!document.querySelector('#kpad [data-k=NA]')?[k.offsetWidth,k.offsetHeight]:null})()")
      check(bool(kp) and await pg.is_hidden("#pickPop"), f"{tag}: tapping Percent slope opens the small keypad straight away — a dash, no NA key ({kp})")
      for key in ["del", "del", "del", "del", "del", "6", "-", "1", "2", "ok"]: await pg.tap(f'#kpad [data-k="{key}"]'); await pg.wait_for_timeout(40)
      await pg.wait_for_timeout(200)
      check(await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.slope") == "6-12", f"{tag}: slope typed as 6-12")
      # land use: type…
      await pg.tap('#logBody [data-st="landuse"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      first = await pg.evaluate("document.querySelector('#pickPop button')?.textContent")
      check(first == "Type…", f"{tag}: land use list starts with Type… ({first})")
      await pg.evaluate("[...document.querySelectorAll('#pickPop button')].find(b=>b.textContent==='Type…').click()"); await pg.wait_for_timeout(200)
      await pg.fill('#logBody [data-sto="landuse"]', "old orchard"); await pg.press('#logBody [data-sto="landuse"]', "Enter"); await pg.wait_for_timeout(200)
      check(await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.landuse") == "old orchard" and await pg.inner_text('#logBody [data-st="landuse"]') == "old orchard", f"{tag}: land use typed in")
      check(not await pg.evaluate("!!document.querySelector('#logBody [data-sec=\"site\"]')"), f"{tag}: no Site details section at the bottom")
      # limiting conditions left blank: N/A, or > the deepest depth (a preference)
      await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');h.field.hz=[{hz:'Ap',top:'0',bot:'9'},{hz:'Bt',top:'9',bot:'60'}];})()")
      await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      ph = lambda: pg.evaluate("document.querySelector('#logBody .flim [data-lv]')?.placeholder")
      xy = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');return __osm.scr(h.pts[0][0],h.pts[0][1])})()")
      await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(600)
      check(await ph() == "N/A", f"{tag}: blank limiting conditions show N/A by default ({await ph()})")
      await pg.tap("#logClose"); await pg.evaluate("openSettings('lim')"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('input[name=limblank][value=deep]').click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.getElementById('profDlg').hidden = true")
      await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(600)
      check(await ph() == ">60", f"{tag}: with the preference set, they show > the deepest depth ({await ph()})")
      # Land Use / Vegetation choices from Preferences
      await pg.tap("#logClose"); await pg.evaluate("openSettings('landuse')"); await pg.wait_for_timeout(300)
      check(await pg.evaluate("document.getElementById('setLanduse')?.value.includes('Hay field')"), f"{tag}: Preferences lists the land use choices")
      await pg.fill("#setLanduse", "Old orchard\nHay field\nVineyard"); await pg.wait_for_timeout(100)
      await pg.evaluate("document.getElementById('profDlg').hidden = true")
      await pg.touchscreen.tap(xy[0], xy[1] - 6); await pg.wait_for_timeout(600)
      await pg.tap('#logBody [data-st="landuse"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      lu = await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent)")
      check(lu[0] == "Type…" and "Old orchard" in lu and "Vineyard" in lu and "Pasture" not in lu, f"{tag}: the soil log uses them ({lu})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
