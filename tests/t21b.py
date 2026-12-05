import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19.5}"); await pg.wait_for_timeout(200)
    # area (closed polyline) on the right
    await pg.click("[data-tool=polyline]"); await pg.keyboard.press("Escape") if await pg.is_visible("#toolMenu") else None
    for (x,y) in [(1100,300),(1450,320),(1500,650),(1150,640),(1080,500)]: await pg.mouse.move(x,y); await pg.mouse.click(x,y)
    await pg.mouse.move(1100,300); await pg.mouse.click(1100,300)
    await pg.click("[data-tool=polyline]"); await pg.wait_for_timeout(100); await pg.keyboard.press("Escape") if await pg.is_visible("#toolMenu") else None
    # open polyline: starts on the area's top-left corner, goes left/down, ends on the bottom edge (snap)
    for (x,y) in [(1100,300),(900,310),(860,480),(880,660),(1250,642)]: await pg.mouse.move(x,y); await pg.wait_for_timeout(30); await pg.mouse.click(x,y)
    await pg.keyboard.press("Enter"); await pg.keyboard.press("Escape"); await pg.keyboard.press("Escape")
    print(await pg.evaluate("__osm.items.map(i=>i.type+':'+i.pts.length).join(', ')"))
    await pg.mouse.click(879,400); await pg.wait_for_timeout(200)
    print("panel says:", (await pg.inner_text("#props")).split("\n")[0:1], "| has fill option:", await pg.locator("input[name=pFill]").count())
    await pg.click("input[name=pFill][value=hatch] >> xpath=.."); await pg.wait_for_timeout(200)
    print(await pg.inner_text("#props [data-live]"))
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
    await pg.screenshot(path="/home/claude/shots/fillagainst.png", clip={"x":700,"y":250,"width":760,"height":460})
    # drag the area's corner: fill follows
    await pg.mouse.click(1300,312); await pg.wait_for_timeout(100)
    await pg.mouse.move(1150,640); await pg.mouse.down(); await pg.mouse.move(1180,700, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(150)
    await pg.keyboard.press("Escape"); await pg.screenshot(path="/home/claude/shots/fillagainst2.png", clip={"x":700,"y":250,"width":760,"height":480})
    print(errs); await b.close()
asyncio.run(main())
