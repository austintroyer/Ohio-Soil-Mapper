import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile, name):
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)+" @ "+(e.stack or "")[:200]))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.evaluate("document.getElementById('simItem').click()"); await pg.evaluate("__osm.gpsStart()"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(200)
    async def choose(sel, v):
      open_here = await pg.evaluate(f"(()=>{{const c=document.querySelector('{sel}');return !document.getElementById('pickPop').hidden && c.classList.contains('picking')}})()")
      if not open_here: await pg.click(sel)
      ov = await pg.evaluate("""(()=>{const c=document.querySelector('.pk.picking');if(!c)return null;const row=c.closest('tr').getBoundingClientRect(),p=document.getElementById('pickPop').getBoundingClientRect();
        return {overlap: !(p.bottom<=row.top+1 || p.top>=row.bottom-1), rowVisible: row.top>=0 && row.bottom<=innerHeight, w: Math.round(p.width), h: Math.round(p.height)}})()""")
      if ov: checks.append(ov)
      await pg.click(f'#pickPop button[data-v="{v}"]'); await pg.wait_for_timeout(40)
    rows = [["A","8","10YR 4/3","__none","__none","sil","20","3","2","m","gr","fr"],["A","20","10YR 4/3","__none","__none","sil","20","3","2","m","gr","fr"],["B","48","10YR 5/4","10YR 5/6","10YR 6/2","sicl","30","3","2","m","sbk","fr"]]
    geo=None; checks=[]
    for i,r in enumerate(rows):
      for col,v in enumerate(r):
        sel=f'.fz tr[data-i="{i}"] [data-col="{col}"]'
        if await pg.evaluate(f"document.querySelector('{sel}').classList.contains('pk')"):
          if i == 0 and col == 2:
            await pg.click(sel) if await pg.evaluate("document.getElementById('pickPop').hidden") else None
            geo = await pg.evaluate(f"(()=>{{const c=document.querySelector('{sel}').getBoundingClientRect(),p=document.getElementById('pickPop').getBoundingClientRect();return {{cellBottom:Math.round(c.bottom),cellTop:Math.round(c.top),popTop:Math.round(p.top),popBottom:Math.round(p.bottom),popH:Math.round(p.height),popW:Math.round(p.width),screen:[innerWidth,innerHeight]}}}})()")
          await choose(sel, v)
        else:
          await pg.fill(sel, v); await pg.press(sel, "Enter"); await pg.wait_for_timeout(40)
      o=f'.fz tr[data-i="{i}"] [data-col="12"]'; await pg.fill(o, ""); await pg.press(o, "Enter"); await pg.wait_for_timeout(40)
    print(name, "lists opened:", len(checks), "| covering the active row:", sum(c["overlap"] for c in checks), "| row off screen:", sum(not c["rowVisible"] for c in checks), "| widths", sorted({c["w"] for c in checks}), "| max height", max(c["h"] for c in checks))
    await pg.evaluate("document.activeElement && document.activeElement.blur()")   # (Escape would close the log now that Horizon is a typed box)
    for k,v in [("pswt","20"),("awt",">48"),("hpm",""),("bedrock",""),("restrictive",">48")]:
      await pg.fill(f'.flim [data-lv="{k}"]', v); await pg.press(f'.flim [data-lv="{k}"]', "Enter"); await pg.wait_for_timeout(30)
    print("   focus after Enter on last:", await pg.evaluate("document.activeElement.dataset.lv || document.activeElement.tagName"))
    print("   stored:", await pg.evaluate("__osm.items[0].field.hz.map(z=>[z.hz,z.top+'-'+z.bot,z.matrix,z.conc||'-',z.depl||'-',z.tex,z.clay,z.frag,z.grade,z.size,z.type,z.cons].join(' '))"))
    print("   limits:", await pg.evaluate("[...document.querySelectorAll('.flim [data-lv]')].map(b=>b.value||('('+b.placeholder+')')).join(' ')"), "| limits table height:", await pg.evaluate("Math.round(document.querySelector('.flim').getBoundingClientRect().height)"))
    await pg.evaluate("document.getElementById('logBody').scrollTop=0"); await pg.wait_for_timeout(80)
    await pg.click('.fz tr[data-i="1"] [data-col="6"]'); await pg.wait_for_timeout(100); await pg.screenshot(path=f"/home/claude/shots/pk_{name}.png")
    async with pg.expect_download(timeout=20000) as d: await pg.keyboard.press("Escape"); await pg.evaluate("__osm.formPDF()")
    await (await d.value).save_as(f"/home/claude/shots/pk_{name}.pdf"); print("   errors", errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1400,900,False,"desktop"); await run(b,844,390,True,"landscape"); await run(b,390,844,True,"portrait"); await b.close()
asyncio.run(main())
