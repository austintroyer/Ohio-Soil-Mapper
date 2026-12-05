import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = await b.new_page(viewport={"width":1600,"height":900}, accept_downloads=True); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.evaluate("window.showSaveFilePicker = undefined"); await pg.wait_for_timeout(800)
    await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
    await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
    await pg.evaluate("""(()=>{ const v=__osm.view; const sh=['circle','square','pin','cross','ccross'];
      sh.forEach((s,i)=>{ const it=__osm.addPin([v.cx+60+i*25,v.cy],'TH '+(i+1)); it.style.shape=s; it.style.color='#bf5af2'; }); __osm.commit(__osm.snap()); })()""")
    await pg.click(".irow:has-text('TH 5')"); await pg.wait_for_timeout(250)
    box = await pg.locator("#props").bounding_box()
    await pg.screenshot(path="/home/claude/shots/shapes_panel.png", clip={"x":box["x"]-4,"y":box["y"]-4,"width":box["width"]+8,"height":box["height"]+8})
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
    await pg.screenshot(path="/home/claude/shots/shapes_map.png", clip={"x":1000,"y":380,"width":500,"height":140})
    await pg.click("[data-tool=pin]"); await pg.wait_for_timeout(200)
    box = await pg.locator("#xyShape").bounding_box()
    await pg.screenshot(path="/home/claude/shots/shapes_dialog.png", clip={"x":box["x"]-4,"y":box["y"]-4,"width":box["width"]+8,"height":box["height"]+8})
    await pg.keyboard.press("Escape")
    await pg.click("#tbMap"); await pg.wait_for_timeout(300)
    async with pg.expect_download(timeout=60000) as d: await pg.evaluate("__osm.pvSave('pdf')")
    await (await d.value).save_as("/home/claude/shots/shapes.pdf"); print(errs); await b.close()
asyncio.run(main())
