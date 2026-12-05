import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
    await pg.evaluate("(()=>{ const v=__osm.view; __osm.addPin([v.cx+80,v.cy],'TH 1'); __osm.commit(__osm.snap()); })()")
    await pg.click("[data-tool=polyline]")
    for (x,y) in [(900,300),(1100,320),(1150,500),(920,520)]: await pg.mouse.move(x,y); await pg.mouse.click(x,y)
    await pg.mouse.click(900,300); await pg.keyboard.press("Escape"); await pg.keyboard.press("Escape")
    await pg.click(".irow:has-text('TH 1')"); await pg.wait_for_timeout(200)
    # type a symbol size
    n = pg.locator("#props input.num[data-for='Symbol size']"); await n.fill("12"); await n.press("Enter"); await pg.wait_for_timeout(150)
    # drag the text size slider
    r = pg.locator("#props input[data-n=labelSize]"); await r.fill("18"); await r.dispatch_event("input"); await r.dispatch_event("change"); await pg.wait_for_timeout(150)
    print("pin:", await pg.evaluate("__osm.items[0].style.size"), await pg.evaluate("__osm.items[0].labelSize"), "| text box shows:", await pg.input_value("#props input.num[data-for='Text size']"))
    box = await pg.locator("#props").bounding_box(); await pg.screenshot(path="/home/claude/shots/nums_pin.png", clip={"x":box["x"]-4,"y":box["y"]-4,"width":box["width"]+8,"height":box["height"]+8})
    await pg.mouse.click(1000,310); await pg.wait_for_timeout(200)
    a = pg.locator("#props input.num[data-for='Fill strength']"); await pg.click("input[name=pFill][value=tint] >> xpath=.."); await a.fill("40"); await a.press("Enter"); await pg.wait_for_timeout(150)
    print("area alpha:", await pg.evaluate("__osm.items.find(i=>i.type==='poly').style.alpha"))
    box = await pg.locator("#props").bounding_box(); await pg.screenshot(path="/home/claude/shots/nums_area.png", clip={"x":box["x"]-4,"y":box["y"]-4,"width":box["width"]+8,"height":box["height"]+8})
    print(errs); await b.close()
asyncio.run(main())
