import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile, name):
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)+" @ "+(e.stack or "")[:400]))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])")
    print(name, "class options:", await pg.evaluate("[...document.querySelectorAll('.qt tr.blank [data-q=tex] option')].slice(1,7).map(o=>o.textContent).join(' ')"))
    for tex, grade, bot in [("sil",None,"8"),("sil",None,"16"),("sil",None,"23"),("l","1","43")]:
      await pg.select_option('.qt tr.blank [data-q=tex]', tex); await pg.wait_for_timeout(60)
      if grade:
        i = await pg.evaluate("__osm.items[0].field.hz.length-1"); await pg.select_option(f'.qt tr[data-i="{i}"] [data-q=grade]', grade); await pg.wait_for_timeout(60)
        await pg.click(f'.qt tr[data-i="{i}"] [data-z=bot]')
      await pg.keyboard.type(bot); await pg.wait_for_timeout(60)
    await pg.fill('.qt tr[data-i="0"] [data-z=hz]', "A")
    await pg.check('.lim2[data-k=pswt] [data-l=present]'); await pg.wait_for_timeout(80); await pg.keyboard.type("16"); await pg.wait_for_timeout(120)
    rows = await pg.evaluate("__osm.items[0].field.hz.map(z=>[JSON.stringify(z.hz),z.top+'-'+z.bot,z.tex,'g'+z.grade,z.clay+'%',z.frag,z.size,z.type,z.cons,z.matrix,z.conc||'-',z.depl||'-'].join(' '))")
    print("   rows:", rows)
    print("   limits:", await pg.evaluate("[...document.querySelectorAll('.lim2')].map(e=>e.dataset.k+'='+(e.classList.contains('on')?e.querySelector('[data-l=v]').value:e.querySelector('.nf').textContent)).join('  ')"))
    await pg.screenshot(path=f"/home/claude/shots/qv_{name}.png")
    await pg.click("#logMode"); await pg.wait_for_timeout(150); print("   full form table rows:", await pg.evaluate("document.querySelectorAll('.hzt tbody tr').length"))
    await pg.click("#logMode")
    async with pg.expect_download(timeout=20000) as d: await pg.click("#logPdf")
    await (await d.value).save_as(f"/home/claude/shots/qv_{name}.pdf")
    print("   errors", errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,390,844,True,"phone"); await run(b,844,390,True,"landscape"); await run(b,1400,900,False,"desktop"); await b.close()
asyncio.run(main())
