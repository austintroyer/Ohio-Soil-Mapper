# Evaluate → measure (user, 2026-12-03 night): keep tapping points; each leg shows its length, the red Stop Measuring button
# (top centre, under the search bar) shows the total and ends measuring. Phone, tablet (both ways) and computer.
import asyncio, math
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
TOP = lambda sel: f"""(()=>{{const e=document.querySelector('{sel}');if(!e||e.closest('[hidden]'))return false;const r=e.getBoundingClientRect();if(!r.width)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))&&r.left>=0&&r.right<=innerWidth}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag,w,h,mob in [("phone",390,844,True),("tablet",1180,820,True),("tablet upright",820,1180,True),("desktop",1400,900,False)]:
      ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
      hdr = "#modeBar" if w >= 820 else "#topBar"; tap = pg.tap if mob else pg.click
      await tap(f'{hdr} [data-mode="evaluate"]'); await pg.wait_for_timeout(200)
      await pg.evaluate("__osm.view = {cx: -9112346, cy: 4848475, z: 19}"); await pg.wait_for_timeout(200)
      await tap("#measBtn"); await pg.wait_for_timeout(150)
      check(await pg.evaluate(TOP("#measStop")) and (await pg.inner_text("#measStop")).strip() == "Stop Measuring", f"{tag}: red Stop Measuring button shows and isn't covered")
      sb = await pg.evaluate("(()=>{const s=document.querySelector('.search');const v=getComputedStyle(s).display!=='none';const r=document.querySelector('.search .sbar').getBoundingClientRect(),m=document.getElementById('measBar').getBoundingClientRect();return {searchShown:v, below: !v || m.top >= r.bottom - 1, mid: Math.round(m.left + m.width/2)}})()"); print("  ", sb)
      check(sb["below"], f"{tag}: it sits below the search bar")
      cx, cy = (w + (424 if w >= 820 else 0))/2, h/2 + 60
      if not mob:   # a hovering pointer (stylus / mouse) after the first point: the line follows it and the total counts it
        await pg.mouse.click(cx - 200, cy); await pg.wait_for_timeout(150); await pg.mouse.move(cx - 100, cy, steps=4); await pg.wait_for_timeout(250)
        t1 = await pg.inner_text("#measInfo"); await pg.mouse.move(cx, cy, steps=4); await pg.wait_for_timeout(250); t2 = await pg.inner_text("#measInfo"); print("   hover:", t1, "→", t2)
        check(t1.startswith("Total") and t2.startswith("Total") and t1 != t2, f"{tag}: after the first point the distance follows the hovering pointer")
        await tap("#measStop"); await pg.wait_for_timeout(100); await tap("#measBtn"); await pg.wait_for_timeout(100)
      pts = [(cx - 120, cy), (cx, cy), (cx, cy + 120), (cx + 100, cy + 120)]
      for x, y in pts:
        if mob: await pg.touchscreen.tap(x, y)
        else: await pg.mouse.click(x, y)
        await pg.wait_for_timeout(150)
      info = await pg.inner_text("#measInfo"); print("  ", info)
      check(info.startswith("Total") and "leg" not in info, f"{tag}: four taps give the overall length")
      check(await pg.evaluate("document.getElementById('measBtn').getAttribute('aria-pressed')") == "true", f"{tag}: still measuring after many taps")
      z0 = await pg.evaluate("__osm.view.z"); lx, ly = pts[-1]
      if mob: await pg.touchscreen.tap(lx + 40, ly); await pg.wait_for_timeout(100); await pg.touchscreen.tap(lx + 40, ly)
      else: await pg.mouse.move(lx + 40, ly); await pg.mouse.down(); await pg.mouse.up(); await pg.mouse.down(click_count=2); await pg.mouse.up(click_count=2)
      await pg.wait_for_timeout(300); info2 = await pg.inner_text("#measInfo"); print("   ended:", info2)
      check("tap to measure again" in info2 and info2.startswith("Total") and await pg.evaluate("__osm.view.z") == z0, f"{tag}: a double tap ends the line, the total stays (no zoom)")
      if mob: await pg.touchscreen.tap(cx, cy - 150)
      else: await pg.mouse.click(cx, cy - 150)
      await pg.wait_for_timeout(200)
      check("first point" not in (await pg.inner_text("#measInfo")) and "double-tap to end" in await pg.inner_text("#measInfo"), f"{tag}: the next tap starts a new line")
      await pg.screenshot(path=f"/home/claude/shots/measure_{tag}.png")
      await tap("#measStop"); await pg.wait_for_timeout(150)
      check(await pg.evaluate("document.getElementById('measBtn').getAttribute('aria-pressed')") == "false" and await pg.is_hidden("#measBar"), f"{tag}: Stop Measuring ends it")
      check(not errs, f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
