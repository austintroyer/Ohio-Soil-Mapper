import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile, name):
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)+" @ "+(e.stack or "")[:160]))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
    vis = lambda sel: pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');return !!e && getComputedStyle(e).display!=='none' && !e.hidden && e.offsetParent!==null}})()")
    print(name, "old map opens in:", await pg.evaluate("document.body.dataset.mode"))
    await pg.evaluate("document.getElementById('simItem').click()")
    await pg.evaluate("document.getElementById('jobsNew').click(); document.getElementById('jnGo').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await pg.wait_for_selector("#jobDlg:not([hidden])")
    print("   new job -> mode:", await pg.evaluate("document.body.dataset.mode"))
    await pg.fill('[data-j="address"]', "123 Test Rd"); await pg.fill('[data-j="client"]', "Test Applicant"); await pg.click("#jobDone"); await pg.wait_for_timeout(150)
    print("   after Job Done -> mode:", await pg.evaluate("document.body.dataset.mode"), "| drawing toolbar shown:", await vis("#toolbar"), "| evaluate bar shown:", await vis("#evalBar"))
    await pg.click("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.click("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])")
    for col,v in [(0,"A"),(1,"9"),(2,"10YR 4/3"),(3,"__none"),(4,"__none"),(5,"sil")]:
      sel=f'.fz tr[data-i="0"] [data-col="{col}"]'
      if await pg.evaluate(f"document.querySelector('{sel}').classList.contains('pk')"):
        if not await pg.evaluate(f"!document.getElementById('pickPop').hidden && document.querySelector('{sel}').classList.contains('picking')"): await pg.click(sel)
        await pg.click(f'#pickPop button[data-v="{v}"]')
      else: await pg.fill(sel, v); await pg.press(sel, "Enter")
      await pg.wait_for_timeout(30)
    await pg.keyboard.press("Escape"); await pg.click("#logClose")
    await pg.click("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])"); await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Spring').click()"); await pg.wait_for_timeout(400)
    print("   items:", await pg.evaluate("__osm.items.map(i=>i.label+'/'+i.kind+(i.obs?'/'+i.obs.type+':'+i.obs.note:''))"))
    await pg.click('.modebar [data-mode="finalize"]:visible, #topBar [data-mode="finalize"]:visible'); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(300)
    print("   review:", await pg.evaluate("[...document.querySelectorAll('.fincap b')].map(b=>b.textContent).join(',')"), "| pages:", await pg.evaluate("document.querySelectorAll('.fpg').length"), "| orange (missing) spots:", await pg.evaluate("document.querySelectorAll('.ff.miss').length"))
    await pg.evaluate("document.querySelector('#topBar [data-mode=\"map\"]').click()"); await pg.wait_for_timeout(150)
    print("   map mode -> toolbar shown:", await vis("#toolbar"), "| evaluate bar shown:", await vis("#evalBar"))
    if name == "desktop":
      await pg.click("#tbMap"); await pg.wait_for_timeout(800); await pg.click("#pvRep")
      for _ in range(60):
        await pg.wait_for_timeout(500); m = await pg.inner_text("#pvMsg")
        if "added to" in m or "Couldn" in m: break
      print("   Add map to report:", m[:90]); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
    async with pg.expect_download(timeout=20000) as d:
      pg.once("dialog", lambda dl: asyncio.ensure_future(dl.accept()))
      await pg.evaluate("document.querySelector('#fileMenu [data-act=report]').click()")   # the ⋯ menu is gone (user, 2026-12-04); the full report has no button yet
    dl = await d.value; await dl.save_as(f"/home/claude/shots/report_{name}.pdf"); print("   report:", dl.suggested_filename)
    await pg.screenshot(path=f"/home/claude/shots/mode_{name}.png")
    print("   errors", errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,1400,900,False,"desktop"); await run(b,390,844,True,"phone"); await b.close()
asyncio.run(main())
