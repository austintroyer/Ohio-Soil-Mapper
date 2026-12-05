import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, m):
  ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=m, has_touch=m); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true")
  await pg.wait_for_timeout(600); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true; document.body.classList.remove('jobsopen'); setMode('map')"); await pg.wait_for_timeout(300)   # the app now opens on All Jobs / Job info: go to Create Map
  await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
  await pg.click("[data-tool=pin]"); await pg.wait_for_timeout(200)
  await pg.screenshot(path=f"/home/claude/shots/addpin_{w}.png")
  # paste a report-style pair into latitude
  await pg.fill("#xyLat", "40.825767 081.785498"); await pg.wait_for_timeout(100)
  print(w, "paste split:", await pg.input_value("#xyLat"), await pg.input_value("#xyLon"))
  await pg.click("#xyAdd"); await pg.wait_for_timeout(300)
  await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:19}"); await pg.wait_for_timeout(200)
  # choose on map
  await pg.click("[data-tool=pin]"); await pg.click("#xyPick"); await pg.wait_for_timeout(150)
  print(w, "dialog hidden while picking:", await pg.is_hidden("#xyDlg"), "|", await pg.inner_text("#dbS"))
  if m: await pg.touchscreen.tap(200, 400)
  else: await pg.mouse.click(900, 450)
  await pg.wait_for_timeout(200)
  print(w, "back with:", await pg.is_visible("#xyDlg"), await pg.input_value("#xyLat"), await pg.input_value("#xyLon"))
  await pg.screenshot(path=f"/home/claude/shots/addpin_picked_{w}.png")
  await pg.wait_for_timeout(200)   # picking on the map now places the pin directly
  # empty → error message
  await pg.click("[data-tool=pin]"); await pg.click("#xyAdd"); print(w, "empty:", await pg.inner_text("#xyErr"))
  await pg.keyboard.press("Escape")
  print(w, await pg.evaluate("__osm.items.map(i=>i.label).join(', ')"), errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1600,900,False); await run(b,390,844,True); await b.close()
asyncio.run(main())
