import asyncio, math
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}")
    await pg.click("[data-tool=polyline]"); await pg.keyboard.press("Escape") if await pg.is_visible("#toolMenu") else None
    for (x,y) in [(900,300),(1200,300),(1230,560),(880,580),(900,300)]: await pg.mouse.move(x,y); await pg.mouse.click(x,y)
    await pg.wait_for_timeout(200)
    # drag corner 3 (1230,560) toward where it would be square with both neighbours (~1200,580) while holding Shift
    await pg.mouse.move(1230,560); await pg.mouse.down(); await pg.keyboard.down("Shift")
    for k in range(1,11): await pg.mouse.move(1230-3*k, 560+2*k); await pg.wait_for_timeout(20)
    await pg.wait_for_timeout(100)
    await pg.screenshot(path="/home/claude/shots/esnap.png", clip={"x":840,"y":250,"width":520,"height":380})
    await pg.mouse.up(); await pg.keyboard.up("Shift"); await pg.wait_for_timeout(200)
    P = await pg.evaluate("__osm.items[0].pts"); n=len(P); ang=[]
    for i in range(n):
      a=P[i-1]; c=P[i]; d=P[(i+1)%n]; v1=(a[0]-c[0],a[1]-c[1]); v2=(d[0]-c[0],d[1]-c[1])
      ang.append(round(math.degrees(math.acos((v1[0]*v2[0]+v1[1]*v2[1])/math.hypot(*v1)/math.hypot(*v2))),2))
    print("corner angles after Shift-drag:", ang, errs); await b.close()
asyncio.run(main())
