import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1400,"height":900}); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800); await pg.evaluate("localStorage.setItem('osm1-nohome','1'); document.getElementById('jobsPage').hidden=true")
    await pg.evaluate("document.getElementById('simItem').click()"); await pg.wait_for_timeout(200)
    print("menu now:", await pg.evaluate("document.getElementById('simItem').textContent"))
    box = await pg.evaluate("(()=>{const b=document.getElementById('map').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()")
    v0 = await pg.evaluate("[__osm.view.cx,__osm.view.cy]")
    await pg.mouse.move(*box); await pg.mouse.down(); await pg.mouse.move(box[0]+150, box[1]+80, steps=8); await pg.mouse.up(); await pg.wait_for_timeout(200)
    v1 = await pg.evaluate("[__osm.view.cx,__osm.view.cy]")
    print("map stayed put while dragging:", v0 == v1, "start center", [round(x,1) for x in v0])
    print("hit test at center", await pg.evaluate("(()=>{const el=document.elementFromPoint(%f,%f);return el.id||el.tagName})()" % tuple(box)))
    await pg.screenshot(path="/home/claude/shots/sim.png")
    await pg.evaluate("__osm.gpsStart()"); await pg.wait_for_selector("#logDlg:not([hidden])", timeout=5000)
    print(await pg.inner_text("#logT"), "|", (await pg.inner_text("#logBody")).split("\n")[0])
    await pg.click("#logClose")
    # second hole after moving the dot again
    print("after hole: me", await pg.evaluate("__osm.me && [__osm.me.x.toFixed(1), __osm.me.y.toFixed(1), __osm.me.fake]"), "view", await pg.evaluate("[__osm.view.cx.toFixed(1),__osm.view.cy.toFixed(1),__osm.view.z]"))
    await pg.evaluate("__osm.view = {cx: __osm.view.cx - 75, cy: __osm.view.cy, z: 19}"); await pg.wait_for_timeout(200)
    box2 = await pg.evaluate("(()=>{const b=document.getElementById('map').getBoundingClientRect(), m=__osm.me, r=2*Math.PI*6378137/256/Math.pow(2,__osm.view.z); return [b.left+b.width/2+(m.x-__osm.view.cx)/r, b.top+b.height/2-(m.y-__osm.view.cy)/r]})()")
    print("under cursor 2:", await pg.evaluate("(()=>{const el=document.elementFromPoint(%f,%f);return el.id||el.className||el.tagName})()" % tuple(box2)))
    await pg.mouse.move(*box2); await pg.mouse.down(); await pg.mouse.move(box2[0]-120, box2[1]+40, steps=6); await pg.mouse.up()
    await pg.evaluate("__osm.gpsStart()"); await pg.wait_for_selector("#logDlg:not([hidden])", timeout=5000); await pg.click("#logClose")
    print("holes:", await pg.evaluate("__osm.items.map(i=>i.label+' '+i.pts[0].map(v=>v.toFixed(1)).join(','))"))
    await pg.reload(); await pg.wait_for_timeout(800); print("after reload still on:", await pg.evaluate("document.getElementById('simItem').textContent"))
    await pg.evaluate("document.getElementById('simItem').click()"); print("turned off:", await pg.evaluate("document.getElementById('simItem').textContent"))
    print("errors", errs); await b.close()
asyncio.run(main())
