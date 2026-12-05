# Item settings (user, 2026-12-04): "Fill %" only shows once a fill is picked; "Text size" only once the shape has text. Tablet + phone.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
SHOWN = "(id)=>{const e=document.getElementById(id);return !!e&&!!e.getClientRects().length}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("""(()=>{const c=[__osm.view.cx,__osm.view.cy];const s=__osm.snap();__osm.items.push({id:50,type:'poly',pts:[[c[0]-50,c[1]-50],[c[0]+50,c[1]-50],[c[0]+50,c[1]+50],[c[0]-50,c[1]+50]],style:{color:'#0a84ff',width:2,dash:'solid',fill:'none',alpha:.2},label:'',legend:''});__osm.commit(s);})()""")
      await pg.evaluate("document.getElementById('sheet').classList.add('open')"); await pg.wait_for_timeout(200)
      await pg.evaluate("[...document.querySelectorAll('#ilist .irow')].at(-1).click()"); await pg.wait_for_timeout(400)
      have = await pg.evaluate("!!document.getElementById('rFillPct')")
      check(have, f"{tag}: the area's settings are open")
      check(not await pg.evaluate(f"({SHOWN})('rFillPct')") and not await pg.evaluate(f"({SHOWN})('rTextSize')"), f"{tag}: no fill, no text: Fill % and Text size don't show")
      await pg.evaluate("[...document.querySelectorAll('input[name=pFill]')].find(r=>r.value!=='none').click()"); await pg.wait_for_timeout(300)
      check(await pg.evaluate(f"({SHOWN})('rFillPct')"), f"{tag}: a fill picked: Fill % shows")
      lab = await pg.evaluate("(()=>{const e=document.querySelector('#props [data-k=label], .props [data-k=label]');return !!e})()")
      if lab:
        await pg.fill(".props [data-k=label]", "Wet area"); await pg.wait_for_timeout(300)
        check(await pg.evaluate(f"({SHOWN})('rTextSize')"), f"{tag}: text typed: Text size shows")
      else: check(False, f"{tag}: found the text box")
      await pg.screenshot(path=f"/home/claude/shots/props_{tag}.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
