import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile, name):
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)+" @ "+(e.stack or "")[:200]))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(200)
    focus = lambda: pg.evaluate("(()=>{const a=document.activeElement;const tr=a.closest('tr');return (tr?'row'+tr.dataset.i:'')+':'+(a.dataset.z||a.dataset.lv||a.tagName)})()")
    rows = [["A","8","10YR 4/3","__none","__none","sil","20","3","2","m","gr","fr"],["A","20","10YR 4/3","__none","__none","sil","20","3","2","m","gr","fr"],["B","48","10YR 5/4","10YR 5/6","10YR 6/2","sicl","30","3","2","m","sbk","fr"]]
    trail=[]
    for i,r in enumerate(rows):
      for col,v in enumerate(r):
        sel = f'.fz tr[data-i="{i}"] [data-col="{col}"]'
        tag = await pg.evaluate(f"document.querySelector('{sel}').tagName")
        if tag == "SELECT":
          await pg.select_option(sel, v)
        else:
          await pg.fill(sel, v); await pg.press(sel, "Enter")
        await pg.wait_for_timeout(40)
        if i == 0 and col < 4: trail.append(await focus())
      await pg.fill(f'.fz tr[data-i="{i}"] [data-col="12"]', ""); await pg.press(f'.fz tr[data-i="{i}"] [data-col="12"]', "Enter"); await pg.wait_for_timeout(40)
      if i == 0: trail.append("after Other+Enter -> " + await focus())
    print(name, "focus moves:", trail)
    for k,v in [("pswt","20"),("awt","__deep"),("hpm","__deep"),("bedrock","__deep"),("restrictive","__deep")]:
      await pg.select_option(f'.flim [data-lv="{k}"]', v); await pg.wait_for_timeout(40)
    print("   stored:", await pg.evaluate("__osm.items[0].field.hz.map(z=>[z.hz,z.top+'-'+z.bot,z.matrix,z.conc||'-',z.depl||'-',z.tex,z.clay,z.frag,z.grade,z.size,z.type,z.cons].join(' '))"))
    print("   limits:", await pg.evaluate("['pswt','awt','restrictive'].map(k=>document.querySelector('.flim [data-lv='+k+']').selectedOptions[0].textContent)"))
    r = await pg.evaluate("(()=>{const w=document.querySelector('.tblwrap'),t=document.querySelector('.fz');return [w.clientWidth,t.scrollWidth]})()"); print("   fits:", r[1] <= r[0] + 1, r)
    await pg.evaluate("document.getElementById('logBody').scrollTop=0; document.activeElement.blur()"); await pg.wait_for_timeout(100)
    await pg.screenshot(path=f"/home/claude/shots/fm_{name}.png")
    async with pg.expect_download(timeout=20000) as d: await pg.click("#logPdf")
    await (await d.value).save_as(f"/home/claude/shots/fm_{name}.pdf"); print("   errors", errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1400,900,False,"desktop"); await run(b,844,390,True,"landscape"); await run(b,390,844,True,"portrait"); await b.close()
asyncio.run(main())
