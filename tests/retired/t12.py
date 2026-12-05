import asyncio, glob
from playwright.async_api import async_playwright
U="/mnt/user-data/uploads/"
async def run(b, w, h, mobile):
  ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True)
  pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type=="error" and "Failed to load" not in m.text else None)
  await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.evaluate("window.showSaveFilePicker = undefined"); await pg.wait_for_timeout(800)
  await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
  await pg.set_input_files("#importFile", glob.glob(U+"70c4e027*.pdf")); await pg.wait_for_selector("#impRes:not([hidden])"); await pg.click("#impGo"); await pg.wait_for_timeout(400)
  if not mobile:
    await pg.click("[data-tool=polyline]")
    for (x,y) in [(800,330),(1000,350),(1050,520),(820,540)]: await pg.mouse.move(x,y); await pg.mouse.click(x,y)
    await pg.mouse.click(800,330); await pg.keyboard.press("Escape")
  await pg.click("#tbMap"); await pg.wait_for_timeout(700)
  await pg.screenshot(path=f"/home/claude/shots/pv_{w}.png")
  print(w, "scale", await pg.evaluate("__osm.PV.scale"), await pg.inner_text("#pvScaleNow"))
  if not mobile:
    box = await pg.evaluate("(()=>{const r=document.getElementById('pvc').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]})()")
    c0 = await pg.evaluate("__osm.PV.c")
    await pg.mouse.move(*box); await pg.mouse.down(); await pg.mouse.move(box[0]+120, box[1]+40, steps=6); await pg.mouse.up()
    print("panned", c0 != await pg.evaluate("__osm.PV.c"))
    await pg.mouse.wheel(0, -200); await pg.wait_for_timeout(200); print("wheel scale", round(await pg.evaluate("__osm.PV.scale"),1), await pg.inner_text("#pvScaleNow"))
    await pg.select_option("#pvScale", "50"); await pg.select_option("#pvPage", "L-p"); await pg.wait_for_timeout(400)
    await pg.screenshot(path=f"/home/claude/shots/pv_{w}_b.png")
    async with pg.expect_download(timeout=60000) as d: await pg.evaluate("__osm.pvSave('pdf')")
    dl = await d.value; await dl.save_as("/home/claude/shots/pv.pdf"); print("saved", dl.suggested_filename, await pg.inner_text("#pvMsg"))
    await pg.keyboard.press("Escape"); print("closed", await pg.is_hidden("#pv"))
  print(errs[:5]); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1600,900,False); await run(b,390,844,True); await b.close()
asyncio.run(main())
