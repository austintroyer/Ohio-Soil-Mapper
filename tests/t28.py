import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
    await pg.evaluate("(()=>{ const v=__osm.view; __osm.addPin([v.cx-60,v.cy],'TH 1'); __osm.addPin([v.cx-40,v.cy-20],'TH 2'); __osm.addPin([v.cx-20,v.cy-30],'TH 3'); __osm.commit(__osm.snap()); })()")
    await pg.click("[data-tool=polyline]")
    for (x,y) in [(900,300),(1100,320),(1150,500),(920,520)]: await pg.mouse.move(x,y); await pg.mouse.click(x,y)
    await pg.mouse.click(900,300); await pg.keyboard.press("Escape"); await pg.keyboard.press("Escape")
    await pg.click(".irow:has-text('TH 1')"); await pg.wait_for_timeout(250)
    await pg.screenshot(path="/home/claude/shots/fly1.png", clip={"x":0,"y":0,"width":1000,"height":620})
    await pg.mouse.click(1000,310); await pg.wait_for_timeout(250)   # area from the map
    await pg.screenshot(path="/home/claude/shots/fly2.png", clip={"x":0,"y":0,"width":1000,"height":720})
    # typing in the flyout still works
    await pg.fill("#props .ph input[data-k=label]", "A"); await pg.click("input[name=pFill][value=tint] >> xpath=..")
    print(await pg.evaluate("(()=>{const i=__osm.items.find(x=>x.type==='poly'); return i.label+'|'+i.style.fill})()"), errs)
    await b.close()
asyncio.run(main())
