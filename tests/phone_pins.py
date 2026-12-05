import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)+" @ "+(e.stack or "")[:160]))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
    vis = lambda sel: pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');if(!e||e.hidden)return false;const r=e.getBoundingClientRect();return getComputedStyle(e).display!=='none' && getComputedStyle(e).visibility!=='hidden' && r.width>0 && r.height>0}})()")
    print("top bar:", await vis("#topBar"), "| bottom panel in Soil map mode:", await vis("#sheet"))
    await pg.tap('#topBar [data-mode="evaluate"]'); await pg.wait_for_timeout(150)
    print("Evaluate -> bottom panel:", await vis("#sheet"), "| evaluate buttons:", await vis("#evalBar"))
    await pg.evaluate("document.getElementById('simItem').click()"); await pg.wait_for_timeout(150)
    await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose"); await pg.wait_for_timeout(200)
    pinxy = "(()=>{const it=__osm.items[0],v=__osm.view,r=2*Math.PI*6378137/256/Math.pow(2,v.z),b=document.getElementById('map').getBoundingClientRect();return [b.left+b.width/2+(it.pts[0][0]-v.cx)/r, b.top+b.height/2-(it.pts[0][1]-v.cy)/r-10]})()"
    x,y = await pg.evaluate(pinxy)
    await pg.mouse.click(x,y); await pg.wait_for_timeout(150)
    print("tap pin -> its soil log opens:", not await pg.is_hidden("#logDlg"), "| or the box:", await vis("#holePop"))   # a tap now opens the log straight away
    if not await pg.is_hidden("#logDlg"): await pg.tap("#logClose"); await pg.wait_for_timeout(150)
    else: await pg.tap("#hpOpen"); await pg.wait_for_timeout(150); await pg.tap("#logClose"); await pg.wait_for_timeout(150)
    p0 = await pg.evaluate("__osm.items[0].pts[0].map(v=>+v.toFixed(1))")
    x,y = await pg.evaluate(pinxy); await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+60,y+40,steps=6); await pg.mouse.up(); await pg.wait_for_timeout(150)
    print("quick swipe over pin -> pin moved:", p0 != await pg.evaluate("__osm.items[0].pts[0].map(v=>+v.toFixed(1))"))
    x,y = await pg.evaluate(pinxy); await pg.mouse.move(x,y); await pg.mouse.down(); await pg.wait_for_timeout(650); await pg.mouse.move(x+60,y+40,steps=6); await pg.mouse.up(); await pg.wait_for_timeout(150)
    p1 = await pg.evaluate("__osm.items[0].pts[0].map(v=>+v.toFixed(1))"); print("press-and-hold drag -> pin moved:", p1 != p0, "| box shown after move:", await vis("#holePop"))
    await pg.evaluate("deleteItem(__osm.items[0].id, true)"); await pg.wait_for_timeout(200)   # the pin's pop-up box is gone: a tap opens the log
    print("Delete -> items left:", await pg.evaluate("__osm.items.length"))
    await pg.tap('#topBar [data-mode="finalize"]'); await pg.wait_for_timeout(150); print("Finalize -> report pages open:", not await pg.is_hidden("#finView"))
    await pg.evaluate("document.getElementById('finX').click()"); await pg.wait_for_timeout(150)
    await pg.tap('#topBar [data-mode="map"]'); await pg.wait_for_timeout(150); print("Map -> drawing toolbar:", await vis("#toolbar"), "| bottom panel:", await vis("#sheet"))
    await pg.tap('#topBar [data-mode="evaluate"]'); await pg.wait_for_timeout(150); await pg.screenshot(path="/home/claude/shots/phone_eval.png")
    print("errors", errs); await b.close()
asyncio.run(main())
