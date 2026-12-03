import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true")
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
    await pg.evaluate("(()=>{ const v=__osm.view; __osm.addPin([v.cx-60,v.cy],'TH 1'); __osm.commit(__osm.snap()); })()")
    await pg.click("[data-tool=polyline]")
    for (x,y) in [(900,300),(1100,320),(1150,500),(920,520)]: await pg.mouse.move(x,y); await pg.mouse.click(x,y)
    await pg.mouse.click(900,300)
    await pg.click("[data-tool=text]"); await pg.mouse.click(1300,450); await pg.fill("#txtIn","Wet area"); await pg.click("#txtForm button[type=submit]")
    await pg.keyboard.press("Escape"); await pg.keyboard.press("Escape")
    shots=[]
    for name, sel in [("pin","TH 1"),("area",None),("text","Wet area")]:
      if name=="area": await pg.mouse.click(1000,310)
      else: await pg.click(f".irow:has-text('{sel}')")
      await pg.wait_for_timeout(200)
      box = await pg.locator("#props").bounding_box()
      await pg.screenshot(path=f"/home/claude/shots/props_{name}.png", clip={"x":box["x"]-4,"y":box["y"]-4,"width":box["width"]+8,"height":box["height"]+8})
      print(name, "panel height:", round(box["height"]))
    # wiring still works: change label in header, fill, legend
    await pg.mouse.click(1000,310); await pg.wait_for_timeout(100)
    await pg.fill("#props .ph input[data-k=label]", "A"); await pg.click("input[name=pFill][value=hatch] >> xpath=.."); await pg.fill("#props input[data-k=legend]", "Soil A")
    print(await pg.evaluate("(()=>{const i=__osm.items.find(x=>x.type==='poly'); return [i.label,i.style.fill,i.legend,i.noLegend].join('|')})()"), errs)
    await b.close()
asyncio.run(main())
