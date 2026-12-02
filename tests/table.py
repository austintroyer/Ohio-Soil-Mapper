import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile):
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(600)
    await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(600)
    await pg.click("#fileBtn"); await pg.click("#simItem"); await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.click("#logMode"); await pg.wait_for_timeout(100); await pg.wait_for_timeout(300)
    opts = await pg.evaluate("[...document.querySelectorAll('.hzt tr.blank select[data-r=preset] option')].slice(0,8).map(o=>o.textContent)")
    print("blank row options:", opts)
    # row 1: A, SIL grade 2, bottom 8
    await pg.select_option('.hzt tr.blank select[data-r=preset]', 'sil|2'); await pg.wait_for_timeout(100)
    print("focused:", await pg.evaluate("document.activeElement.dataset.z"))
    await pg.keyboard.type("8"); await pg.wait_for_timeout(50)
    await pg.select_option('.hzt tr.blank select[data-r=preset]', 'sil|2'); await pg.keyboard.type("16")
    await pg.select_option('.hzt tr.blank select[data-r=preset]', 'sil|2'); await pg.keyboard.type("23")
    await pg.fill('.hzt tr[data-i="2"] [data-z=conc]', "10YR 5/6"); await pg.fill('.hzt tr[data-i="2"] [data-z=depl]', "10YR 6/2")
    await pg.select_option('.hzt tr.blank select[data-r=preset]', 'l|1'); await pg.keyboard.type("43")
    await pg.wait_for_timeout(200)
    print("rows:", await pg.evaluate("__osm.items[0].field.hz.map(z=>[z.hz,z.top+'-'+z.bot,z.matrix,z.conc,z.depl,z.tex,z.clay,z.frag,z.grade,z.size,z.type,z.cons].join(' '))"))
    lims = await pg.evaluate("[...document.querySelectorAll('.lim')].map(e=>e.dataset.k+'='+e.querySelector('[data-l=v]').value)"); print("limits", lims)
    # change bottom of row 0 -> next row top follows
    await pg.fill('.hzt tr[data-i="0"] [data-z=bot]', "9"); await pg.wait_for_timeout(100)
    print("row1 top now:", await pg.evaluate("__osm.items[0].field.hz[1].top"), await pg.inner_text('.hzt tr[data-i="1"] .dep span'))
    await pg.screenshot(path=f"/home/claude/shots/tbl_{w}.png")
    async with pg.expect_download(timeout=20000) as d: await pg.click("#logPdf")
    dl = await d.value; await dl.save_as(f"/home/claude/shots/tbl_{w}.pdf")
    print("errors", errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1400,900,False); await run(b,390,844,True); await b.close()
asyncio.run(main())
