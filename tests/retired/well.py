import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true")
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}")
    await pg.click("[data-tool=well]"); await pg.mouse.move(1050,450); await pg.mouse.click(1050,450); await pg.wait_for_timeout(300)
    box = await pg.locator("#props").bounding_box(); await pg.screenshot(path="/home/claude/shots/wellpanel.png", clip={"x":box["x"]-4,"y":box["y"]-4,"width":box["width"]+8,"height":box["height"]+8})
    n = pg.locator("#props input.num[data-for='Circle radius']"); await n.fill("100"); await n.press("Enter"); await pg.wait_for_timeout(200)
    await pg.keyboard.press("Escape"); await pg.mouse.click(1550,850); await pg.wait_for_timeout(300)
    await pg.screenshot(path="/home/claude/shots/well.png", clip={"x":700,"y":120,"width":800,"height":680})
    it = await pg.evaluate("(()=>{const i=__osm.items[0]; return [i.type, i.label, i.style.radius, i.style.color]})()")
    await pg.mouse.click(1050,450); await pg.wait_for_timeout(200); sel = await pg.evaluate("document.querySelector('#props .tn')?.textContent")
    await pg.evaluate("window.showSaveFilePicker = undefined"); await pg.click("#tbMap"); await pg.wait_for_timeout(1200)
    await pg.screenshot(path="/home/claude/shots/wellpv.png")
    print(it, "| click selects:", sel, errs); await b.close()
asyncio.run(main())
