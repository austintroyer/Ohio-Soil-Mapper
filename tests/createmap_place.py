# Create Map toolbar (user, 2026-12-04): no Add pin; Test hole and Observation instead — pick the name / kind, then tap the map.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = lambda sel: f"""(()=>{{const e=document.querySelector('{sel}');if(!e)return false;const r=e.getBoundingClientRect();if(!r.width)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))&&r.left>=0&&r.right<=innerWidth}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(600)
      hdr = "#modeBar" if W >= 820 else "#topBar"; await pg.tap(f'{hdr} [data-mode="map"]'); await pg.wait_for_timeout(500)
      await pg.evaluate("__osm.view = {cx: -9112346, cy: 4848475, z: 19}"); await pg.wait_for_timeout(300)
      check(not await pg.evaluate("!!document.querySelector('#toolbar [data-tool=pin]')"), f"{tag}: no Add pin in the toolbar")
      if W >= 820: check(await pg.evaluate(VIS("#tbHole")) and await pg.evaluate(VIS("#tbObs")) and await pg.evaluate(VIS("#tbMap")), f"{tag}: Test hole, Observation and Create map all visible in the toolbar")
      else:
        await pg.evaluate("document.getElementById('tbHole').scrollIntoView({inline:'center'})"); check(await pg.evaluate(VIS("#tbHole")), f"{tag}: Test hole in the tool row")
      await pg.evaluate("document.getElementById('tbHole').click()"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_timeout(300)
      x, y = (W + (424 if W >= 820 else 0))/2, H*0.6
      await pg.touchscreen.tap(x, y); await pg.wait_for_timeout(600)
      h = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.type==='pin'&&i.kind==='hole');if(!h)return null;const s=__osm.scr(h.pts[0][0],h.pts[0][1]);return {l:h.label,dx:Math.round(s[0]-%f),dy:Math.round(s[1]-%f)}})()" % (x, y))
      print("  hole:", h); check(bool(h) and abs(h["dx"]) < 30 and abs(h["dy"]) < 30, f"{tag}: Test hole → name → tap: the hole goes where tapped")
      check(not await pg.is_hidden("#logDlg"), f"{tag}: its soil log opens"); await pg.tap("#logClose"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.getElementById('tbObs').click()"); await pg.wait_for_selector("#obsPick:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Spring').click()"); await pg.wait_for_timeout(300)
      await pg.touchscreen.tap(x + 80, y - 60); await pg.wait_for_timeout(500)
      o = await pg.evaluate("(()=>{const o=__osm.items.find(i=>i.label==='Spring');if(!o)return null;const s=__osm.scr(o.pts[0][0],o.pts[0][1]);return {dx:Math.round(s[0]-%f),dy:Math.round(s[1]-%f),gps:!!o.gps}})()" % (x + 80, y - 60))
      print("  observation:", o); check(bool(o) and abs(o["dx"]) < 30 and abs(o["dy"]) < 30 and not o["gps"], f"{tag}: Observation → Spring → tap: it goes where tapped")
      await pg.screenshot(path=f"/home/claude/shots/createmap_place_{tag}.png")
      check(not errs, f"{tag}: no errors {errs}"); await ctx.close()
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
