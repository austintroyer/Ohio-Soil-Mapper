# Review (user, 2026-12-04): the red ✕ in the top-right corner, on top and not covering the Signed bar; the data page centred with the
# other pages (also after zooming); the Method X just above its line. Tablet both ways + phone.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
CEN = "[...document.querySelectorAll('#finPages .fpg')].map(e=>{const r=e.getBoundingClientRect();return Math.round((r.left+r.right)/2)})"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("document.querySelector('[data-mode=\"evaluate\"]').click()"); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]')?.click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.getElementById('evHole').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.getElementById('hnAdd')?.click()"); await pg.wait_for_timeout(400); await pg.evaluate("document.getElementById('logClose')?.click()")
      await pg.evaluate("document.querySelector('[data-mode=\"finalize\"]').click()"); await pg.wait_for_timeout(900)
      x = await pg.evaluate("(()=>{const r=document.getElementById('finX').getBoundingClientRect();return [Math.round(innerWidth-r.right),Math.round(r.top)]})()")
      check(await pg.evaluate(f"({VIS})(document.getElementById('finX'))") and x[0] < 30 and x[1] < 70, f"{tag}: red ✕ in the top-right corner, on top ({x})")
      # pretend it's signed: the Signed bar must not sit under the ✕
      await pg.evaluate("(()=>{__osm.meta.report={state:'signed',at:Date.now(),rev:1};renderSignBar();})()"); await pg.wait_for_timeout(200)
      ov = await pg.evaluate("(()=>{const a=document.getElementById('finX').getBoundingClientRect(),bar=document.getElementById('finBar');if(bar.hidden)return 'no bar';const kids=[...bar.children].map(c=>c.getBoundingClientRect());return kids.some(b=>!(b.right<a.left||b.left>a.right||b.bottom<a.top||b.top>a.bottom))})()")
      check(ov is False, f"{tag}: the ✕ doesn't cover the Signed bar ({ov})")
      check(await pg.evaluate(f"({VIS})(document.getElementById('signFab'))"), f"{tag}: Re-sign button still visible")
      await pg.screenshot(path=f"/home/claude/shots/review_x_{tag.replace(' ', '_')}.png")
      c = await pg.evaluate(CEN); check(len(c) >= 2 and max(c) - min(c) <= 2, f"{tag}: data page centred with the form pages ({c})")
      await pg.evaluate("finScale(1.6)"); await pg.wait_for_timeout(200)
      ws = await pg.evaluate("[...document.querySelectorAll('#finPages .fpg')].map(e=>Math.round(e.getBoundingClientRect().width))")
      check(abs(ws[-1]/ws[0] - 612/792) < 0.01, f"{tag}: after zooming the data page keeps its own shape ({ws})")
      await pg.evaluate("document.querySelector('.finpp').scrollIntoView()"); await pg.wait_for_timeout(200)
      await pg.screenshot(path=f"/home/claude/shots/review_datapage_{tag.replace(' ', '_')}.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
