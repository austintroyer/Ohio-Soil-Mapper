# Create Map, tablets and phones (user, 2026-12-04): picking an item to edit opens its settings inside the list, right under that item — not a box over the map.
# Also: Review's depth list starts from the horizon's top, like the soil log in Evaluate.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H, touch in [("tablet", 1180, 820, True), ("tablet upright", 820, 1180, True), ("phone", 390, 844, True), ("computer", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(600)
      office = await pg.evaluate("document.body.classList.contains('office')")
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(400)
      await pg.evaluate("__osm.view = {cx: -9112346, cy: 4848475, z: 19}"); await pg.wait_for_timeout(300)
      for n, dx in [("Spring", -60), ("Wet area", 60), ("Tile outlet", 0)]:
        await pg.evaluate("document.getElementById('tbObs').click()"); await pg.wait_for_selector("#obsPick:not([hidden])")
        await pg.evaluate(f"[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==={n!r}).click()"); await pg.wait_for_timeout(250)
        x = (W + (424 if W >= 820 else 0))/2 + dx; await (pg.touchscreen.tap(x, H*0.45) if touch else pg.mouse.click(x, H*0.45)); await pg.wait_for_timeout(400)
      await pg.evaluate("__osm.selId = null; __osm.changed && __osm.changed()"); await pg.wait_for_timeout(200)
      if W < 820: await pg.evaluate("document.querySelector('.sheet')?.classList.add('open')")
      # pick "Wet area" in the list
      await pg.evaluate("[...document.querySelectorAll('#ilist .irow')].find(r=>r.innerText.includes('Wet area')).click()"); await pg.wait_for_timeout(500)
      info = await pg.evaluate("""(()=>{const p=document.getElementById('props');if(p.hidden||!p.offsetParent)return null;const r=p.getBoundingClientRect(),prev=p.previousElementSibling;
        const t=document.elementFromPoint(r.left+r.width/2,Math.min(r.top+20,innerHeight-2));
        return {under:!!prev&&prev.classList.contains('irow')&&prev.classList.contains('sel')&&prev.innerText.includes('Wet area'),inList:!!p.closest('#ilist'),left:Math.round(r.left),right:Math.round(r.right),top:Math.round(r.top),seen:!!t&&p.contains(t)}})()""")
      print(" ", tag, info)
      if office:
        print("  ", tag, "computers: details stay in the right-hand column (unchanged)")
      else:
        check(info and info["under"] and info["inList"], f"{tag}: the settings open in the list right under the picked item")
        check(info and info["seen"], f"{tag}: and they're visible (not hidden behind anything)")
        if W >= 820: check(info and info["right"] <= 420, f"{tag}: nothing covers the map (box ends at {info and info['right']}px, the list's edge)")
        await pg.screenshot(path=f"/tmp/shots/props_inline_{tag.replace(' ','_')}.png")
        # edit the name in the box: the list keeps the box in place and the typing goes on
        inp = await pg.evaluate("!!document.querySelector('#props .ph input.inp')")
        if inp:
          await pg.click("#props .ph input.inp"); await pg.keyboard.type(" 2"); await pg.wait_for_timeout(300)
          check(await pg.evaluate("document.activeElement && document.activeElement.closest('#props') !== null") and "Wet area 2" in await pg.evaluate("document.querySelector('#ilist .irow.sel').innerText"), f"{tag}: typing a new name keeps the box open under the item")
        # pick another item: the box moves under it
        await pg.evaluate("[...document.querySelectorAll('#ilist .irow')].find(r=>r.innerText.includes('Spring')).click()"); await pg.wait_for_timeout(500)
        check(await pg.evaluate("(()=>{const p=document.getElementById('props');const prev=p.previousElementSibling;return !p.hidden&&!!prev&&prev.classList.contains('sel')&&prev.innerText.includes('Spring')})()"), f"{tag}: picking another item moves the box under it")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
