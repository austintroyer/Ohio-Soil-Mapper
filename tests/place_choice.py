# Evaluate (user, 2026-12-04): Add observation and Add private pin offer "Drop pin here" (GPS) or "Choose pin location" (tap the map, with a
# crosshair); Add test hole doesn't. Create Map keeps On the map / Coordinates.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
SEG = lambda i: f"[...document.querySelectorAll('#{i} .seg label')].filter(l=>!l.hidden&&l.offsetParent).map(l=>l.innerText.trim())"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      mx, my = ((W + 424)/2 if W >= 820 else W/2), H*0.62
      # test hole: no choice
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])")
      check(await pg.is_hidden("#hnW"), f"{tag}: Add test hole has no Drop pin here / Choose pin location")
      await pg.tap("#hnX"); await pg.wait_for_timeout(200)
      # observation
      await pg.tap("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])")
      seg = await pg.evaluate(SEG("opW")); check(seg == ["Drop pin here", "Choose pin location"], f"{tag}: observation choices {seg}")
      check(await pg.evaluate("document.querySelector('input[name=opWM][value=gps]').checked"), f"{tag}: Drop pin here is the default")
      await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Spring').click()"); await pg.wait_for_timeout(500)
      o = await pg.evaluate("(()=>{const o=__osm.items.find(i=>i.label==='Spring');return o?{gps:!!o.gps}:null})()")
      check(o and o["gps"], f"{tag}: Drop pin here puts it at the GPS spot")
      await pg.evaluate("document.getElementById('obsDlg') && (document.getElementById('obsDlg').hidden = true)")
      await pg.tap("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])")
      await pg.tap('#opW .w-map'); await pg.wait_for_timeout(150)
      await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Wet area').click()"); await pg.wait_for_timeout(400)
      check(await pg.is_hidden("#obsPick") and not await pg.is_hidden("#drawbar") and "Wet area" in await pg.inner_text("#drawbar"), f"{tag}: Choose pin location: the box goes, the bar says to tap the map")
      check(await pg.evaluate("(()=>{const e=document.getElementById('drawbar'),r=e.getBoundingClientRect();return [[r.left+12,r.top+r.height/2],[r.right-20,r.top+r.height/2],[r.left+r.width/2,r.top+8]].every(([x,y])=>{const t=document.elementFromPoint(x,y);return !!t&&e.contains(t)})})()"), f"{tag}: that bar isn't hidden behind the search")
      # finger down: crosshair under it; lift: placed there
      cdp = await ctx.new_cdp_session(pg)
      await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": mx + 60, "y": my - 40}]}); await pg.wait_for_timeout(150)
      xh = await pg.evaluate("(()=>{const x=document.getElementById('xhair');if(x.hidden)return null;const r=x.getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]})()")
      check(xh and abs(xh[0] - (mx + 60)) < 3 and abs(xh[1] - (my - 40)) < 3, f"{tag}: a crosshair shows where the finger is ({xh})")
      await pg.screenshot(path=f"/tmp/shots/xhair_{tag.replace(' ','_')}.png")
      await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); await pg.wait_for_timeout(600)
      o = await pg.evaluate(f"(()=>{{const o=__osm.items.find(i=>i.label==='Wet area');if(!o)return null;const s=__osm.scr(o.pts[0][0],o.pts[0][1]);return {{dx:Math.round(s[0]-{mx+60}),dy:Math.round(s[1]-{my-40}),gps:!!o.gps}}}})()")
      check(o and abs(o["dx"]) < 25 and abs(o["dy"]) < 25 and not o["gps"], f"{tag}: Choose pin location puts it where tapped ({o})")
      check(await pg.is_hidden("#xhair") and await pg.is_hidden("#drawbar"), f"{tag}: the crosshair and bar go away after")
      await pg.evaluate("document.getElementById('obsDlg') && (document.getElementById('obsDlg').hidden = true)")
      # private pin
      await pg.tap("#evPriv"); await pg.wait_for_selector("#privDlg:not([hidden])"); await pg.fill("#prIn", "Gas line")
      for s in ["#prGo", "#prMap"]: check(await pg.evaluate(f"(()=>{{const e=document.querySelector('{s}'),r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&e.contains(t)}})()"), f"{tag}: {s} visible")
      await pg.screenshot(path=f"/tmp/shots/privchoice_{tag.replace(' ','_')}.png")
      await pg.tap("#prMap"); await pg.wait_for_timeout(300); await pg.touchscreen.tap(mx - 70, my + 30); await pg.wait_for_timeout(600)
      o = await pg.evaluate(f"(()=>{{const o=__osm.items.find(i=>i.priv);if(!o)return null;const s=__osm.scr(o.pts[0][0],o.pts[0][1]);return {{dx:Math.round(s[0]-{mx-70}),dy:Math.round(s[1]-{my+30}),gps:!!o.gps}}}})()")
      check(o and abs(o["dx"]) < 25 and abs(o["dy"]) < 25 and not o["gps"], f"{tag}: private pin — Choose pin location puts it where tapped ({o})")
      # Create Map keeps On the map / Coordinates
      await mode("map"); await pg.wait_for_timeout(300); await pg.evaluate("document.getElementById('tbObs').click()"); await pg.wait_for_selector("#obsPick:not([hidden])")
      seg = await pg.evaluate(SEG("opW")); check(seg == ["On the map", "Coordinates"], f"{tag}: Create Map choices {seg}")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
