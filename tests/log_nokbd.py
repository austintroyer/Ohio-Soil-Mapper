# Evaluate (user, 2026-12-04): tapping a test hole opens its soil log without bringing the keyboard up — the tap's own click used to land on
# a box in the log that had just opened under the finger.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"evaluate\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(500)
      results = []
      for sel in ["#logBody textarea", "#logBody .flim input[data-ln]", "#logBody .fz input"]:
        spot = await pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');if(!e)return null;const r=e.getBoundingClientRect();return r.width&&r.top>0&&r.bottom<innerHeight?[r.left+r.width/2,r.top+r.height/2]:null}})()")
        if not spot: continue
        await pg.tap("#logClose"); await pg.wait_for_timeout(300)
        # put the test hole right under where that box will be
        await pg.evaluate(f"(()=>{{const h=__osm.items.find(i=>i.type==='pin'),v=__osm.view,res=156543.03392804097/Math.pow(2,v.z);__osm.view={{...v,cx:h.pts[0][0]-({spot[0]}-innerWidth/2)*res,cy:h.pts[0][1]+({spot[1]}-innerHeight/2)*res}}}})()"); await pg.wait_for_timeout(500)
        xy = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin');return __osm.scr(h.pts[0][0],h.pts[0][1])})()")
        hit = await pg.evaluate(f"(()=>{{const e=document.elementFromPoint({xy[0]},{xy[1]});return e&&e.tagName}})()")
        if hit != "CANVAS": continue   # a panel is over that spot; can't tap the pin there
        await pg.touchscreen.tap(xy[0], xy[1]); await pg.wait_for_timeout(700)
        opened = not await pg.is_hidden("#logDlg")
        act = await pg.evaluate("(()=>{const a=document.activeElement;return a?a.tagName+(a.dataset&&Object.keys(a.dataset).length?'['+Object.keys(a.dataset)[0]+']':''):''})()")
        results.append((sel, opened, act))
        if not opened:   # it might have shown the little menu instead
          continue
      print("  ", tag, results)
      if results: check(all(o for _, o, _ in results), f"{tag}: tapping the test hole opens its soil log")
      else: print("  ", tag, "(the log covers the whole map here — nothing to tap through)")
      check(all(a not in ("INPUT", "TEXTAREA") and not a.startswith("INPUT") and not a.startswith("TEXTAREA") for _, _, a in results), f"{tag}: no box is focused, so no keyboard")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
