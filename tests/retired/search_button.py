import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for (w,h,n,mode) in [(390,844,"phone","map"),(390,844,"phone_eval","evaluate")]:
      pg = await (await b.new_context(viewport={"width":w,"height":h}, is_mobile=w<500, has_touch=w<500)).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
      if mode == "evaluate": await pg.click('.modebar [data-mode="evaluate"]:visible, #topBar [data-mode="evaluate"]:visible'); await pg.wait_for_timeout(200)
      vis = lambda sel: pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');return !!e && e.offsetParent!==null}})()")
      await pg.screenshot(path=f"/home/claude/shots/sb_{n}_closed.png")
      closed = await vis("#q")
      await pg.click("#searchBtn"); await pg.wait_for_timeout(150)
      opened = await vis("#q"); focused = await pg.evaluate("document.activeElement.id")
      await pg.screenshot(path=f"/home/claude/shots/sb_{n}_open.png")
      await pg.keyboard.press("Escape"); await pg.wait_for_timeout(100)
      await pg.click("#searchBtn"); await pg.wait_for_timeout(150); await pg.mouse.click(w//2, h//2); await pg.wait_for_timeout(150); print(n, "tap the map -> search hidden:", not await vis("#q"))
      print(n, "search shown when closed:", closed, "| after tapping icon:", opened, "(focus:", focused + ") | after Escape:", await vis("#q"), errs)
    # computers (user): the search bar is always showing right of the side panel, no magnifier; still there after Escape / tapping the map / picking a mode
    for mode in ["map", "evaluate", "job"]:
      pg = await (await b.new_context(viewport={"width":1400,"height":900})).new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
      await pg.click(f'.modebar [data-mode="{mode}"]'); await pg.wait_for_timeout(200)
      if mode == "job": await pg.click("#jobDone"); await pg.wait_for_timeout(150)
      vis = lambda sel: pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');return !!e && e.offsetParent!==null}})()")
      box = await pg.evaluate("(()=>{const a=document.querySelector('.search .sbar').getBoundingClientRect(), s=document.getElementById('sheet').getBoundingClientRect(); return {right_of_panel: a.left > s.right, top: Math.round(a.top)}})()")
      await pg.keyboard.press("Escape"); await pg.mouse.click(1000, 600); await pg.wait_for_timeout(150)
      print("desktop", mode, "| search showing:", await vis("#q"), box, "| magnifier shown:", await vis("#searchBtn"), errs)
    await b.close()
asyncio.run(main())
