# Horizon names (user, 2026-12-04, NRCS Field Book v4.0): the usual names first, and "Build…" — a small panel that puts a name together
# (master + suffixes + subdivision + parent-material number), greying out combinations the book doesn't allow. Soil log and Review.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
INSIDE = "(()=>{const e=document.getElementById('hzb');if(e.hidden)return null;const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight?[Math.round(r.width),Math.round(r.height)]:false})()"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(400)
      cell = '#logBody .fz tr[data-i="0"] [data-col="0"]'
      await pg.tap(cell); await pg.wait_for_selector("#pickPop:not([hidden])")
      lst = await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent)")
      check(lst[:7] == ["Type…", "Build…", "A", "Ap", "Bt1", "Bt2", "Bt3"] and lst[-1] == "—", f"{tag}: Type… at the very top, Build… under it, the usual names, blank at the very bottom ({lst[:7]} … {lst[-2:]})")
      await pg.evaluate("[...document.querySelectorAll('#pickPop button')].find(b=>b.textContent==='Build…').click()"); await pg.wait_for_timeout(250)
      size = await pg.evaluate(INSIDE); check(bool(size), f"{tag}: Build… opens the small panel, fully on screen ({size})")
      for k, v in [("m", "A")]: await pg.tap(f'#hzb [data-{k}="{v}"]')
      check(await pg.evaluate("document.querySelector('#hzb [data-s=w]').disabled"), f"{tag}: w is greyed out on an A horizon (only with B)")
      for k, v in [("m", "B"), ("s", "x"), ("s", "t"), ("n", "2")]: await pg.tap(f'#hzb [data-{k}="{v}"]'); await pg.wait_for_timeout(40)
      name = await pg.inner_text("#hzb .hzbh b")
      check(name == "Btx2", f"{tag}: B + x + t + 2 reads Btx2 (t before x, the book's order) — got {name}")
      await pg.screenshot(path=f"/tmp/shots/hzb_{tag.replace(' ','_')}.png")
      await pg.tap('#hzb [data-ok="1"]'); await pg.wait_for_timeout(300)
      v = await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.hz[0]?.hz")
      check(v == "Btx2", f"{tag}: the soil log row gets Btx2 ({v})")
      await pg.evaluate("document.getElementById('pickPop').hidden || document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await pg.wait_for_timeout(150)
      await pg.touchscreen.tap(5, H - 5); await pg.wait_for_timeout(200)
      await pg.tap('#logBody .fz tr[data-i="1"] [data-col="0"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      lst = await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent)")
      check(lst[2] == "Btx2", f"{tag}: a built name joins the top of the list next time ({lst[:4]})")
      await pg.touchscreen.tap(5, H - 5); await pg.wait_for_timeout(200)
      await pg.tap("#logClose"); await pg.wait_for_timeout(200)
      # Review
      await mode("finalize"); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(800)
      n = await pg.evaluate("[...document.querySelectorAll('.ff')].find(b=>/row 1 · Horizon/.test(b.getAttribute('aria-label')))?.dataset.n")
      await pg.tap(f'.ff[data-n="{n}"]'); await pg.wait_for_selector("#pickPop:not([hidden])")
      await pg.evaluate("[...document.querySelectorAll('#pickPop button')].find(b=>b.textContent==='Build…').click()"); await pg.wait_for_timeout(250)
      check(await pg.evaluate("document.querySelector('#hzb .hzbh b').textContent") == "Btx2", f"{tag}: Review's Build… starts from the cell's name")
      for k, v in [("p", "2"), ("m", "BC"), ("s", "t"), ("n", "")]: await pg.tap(f'#hzb [data-{k}="{v}"]'); await pg.wait_for_timeout(40)
      await pg.tap('#hzb [data-ok="1"]'); await pg.wait_for_timeout(400)
      v = await pg.evaluate("__osm.items.find(i=>i.type==='pin').field.hz[0]?.hz")
      check(v == "2BCx", f"{tag}: Review: 2 + BC (x kept, t off) = 2BCx ({v})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
