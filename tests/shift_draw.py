import asyncio, math
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
    await pg.click("[data-tool=polyline]")
    await pg.mouse.move(900,300); await pg.mouse.click(900,300)
    await pg.keyboard.down("Shift")
    for (x,y) in [(1200,345),(1260,560)]: await pg.mouse.move(x,y); await pg.wait_for_timeout(50); await pg.mouse.click(x,y)
    await pg.mouse.move(980,610); await pg.wait_for_timeout(150)
    await pg.screenshot(path="/home/claude/shots/shift.png", clip={"x":820,"y":230,"width":560,"height":460})
    await pg.mouse.click(980,610)
    await pg.mouse.move(903,303); await pg.mouse.click(903,303)
    await pg.keyboard.up("Shift"); await pg.wait_for_timeout(200)
    print("items", await pg.evaluate("__osm.items.length"), "dbS:", await pg.inner_text("#dbS")); await pg.screenshot(path="/home/claude/shots/shdbg.png"); return
    P = it["pts"]; n=len(P)
    angs=[]
    for i in range(n):
      a=P[i]; c=P[(i+1)%n]; angs.append(round(math.degrees(math.atan2(c[1]-a[1], c[0]-a[0])),2))
    print(it["type"], n, "side angles:", angs, errs)
    await b.close()
asyncio.run(main())
