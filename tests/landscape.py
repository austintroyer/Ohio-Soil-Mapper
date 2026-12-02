import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile, name):
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile); pg = await ctx.new_page()
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.click("#logMode"); await pg.wait_for_timeout(100)
    for pick, bot in [("sil|2","8"),("sil|2","16"),("sil|2","23"),("l|1","43")]:
      await pg.select_option('.hzt tr.blank select[data-r=preset]', pick); await pg.keyboard.type(bot); await pg.wait_for_timeout(80)
    await pg.fill('.hzt tr[data-i="3"] [data-z=other]', "auger refusal at 43")
    await pg.evaluate("document.getElementById('logBody').scrollTop=0"); await pg.wait_for_timeout(100)
    r = await pg.evaluate("(()=>{const w=document.querySelector('.tblwrap'),t=document.querySelector('.hzt');return [Math.round(w.clientWidth), Math.round(t.scrollWidth), Math.round(w.scrollWidth)]})()")
    print(name, w, "x", h, "wrap/table/scroll widths:", r, "fits:", r[1] <= r[0] + 1)
    cut = await pg.evaluate("[...document.querySelectorAll('.hzt tr[data-i] .c')].filter(e=>e.value && e.scrollWidth>e.clientWidth+1).map(e=>e.dataset.z+':'+e.value)")
    print("   values cut off:", cut[:3], await pg.evaluate("(()=>{const e=document.querySelector('.hzt tr[data-i=\"1\"] [data-z=matrix]');const td=e.parentElement;return [td.clientWidth,e.clientWidth,e.scrollWidth,getComputedStyle(e).fontSize,getComputedStyle(e).fontFamily, getComputedStyle(e).paddingLeft]})()"))
    await pg.screenshot(path=f"/home/claude/shots/land_{name}.png"); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b, 844, 390, True, "iphone14"); await run(b, 667, 375, True, "iphoneSE"); await run(b, 1400, 900, False, "desktop"); await run(b, 390, 844, True, "portrait")
    await b.close()
asyncio.run(main())
