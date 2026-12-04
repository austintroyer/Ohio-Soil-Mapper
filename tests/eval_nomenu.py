# No ⋯ menu anywhere (user, 2026-12-04: first Evaluate, then every stage): emailing, renaming and documents are being reworked.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
DOTS = "[...document.querySelectorAll('button')].filter(b=>b.offsetParent && b.textContent.trim()==='⋯' && getComputedStyle(b).visibility!=='hidden').map(b=>b.id)"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for W,H,tag,touch in [(820,1180,"tablet",True),(1180,820,"tablet sideways",True),(390,844,"phone",True),(1400,900,"computer",False)]:
      ctx = await b.new_context(viewport={"width":W,"height":H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-county','Wayne'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(1500)
      await pg.click("#jobsNew"); await pg.fill("#jnIn", "Dots"); await pg.click("#jnGo"); await pg.wait_for_timeout(800)
      office = await pg.evaluate("document.body.classList.contains('office')")
      for m in ["job", "evaluate", "map", "finalize"]:
        await pg.evaluate(f"(document.querySelector('#topBar [data-mode=\"{m}\"]')?.offsetParent ? document.querySelector('#topBar [data-mode=\"{m}\"]') : document.querySelector('#modeBar [data-mode=\"{m}\"]') || document.querySelector('.otabs [data-mode=\"{m}\"]'))?.click()"); await pg.wait_for_timeout(700)
        mode = await pg.evaluate("document.body.dataset.mode"); dots = await pg.evaluate(DOTS)
        if not (office and m == "evaluate"):
          check(dots == [], f"{tag}: no ⋯ menu in {m} ({dots})")
          tabs = await pg.evaluate("(()=>{const b=document.getElementById('topBar');if(!b.offsetParent)return null;const r=b.getBoundingClientRect(),l=[...b.querySelectorAll('button')].filter(x=>x.offsetParent).pop().getBoundingClientRect();return Math.round(r.right-l.right)})()")
          if tabs is not None: check(tabs < 16, f"{tag}: the tab bar closes up where ⋯ was (gap {tabs}px)")
          await pg.screenshot(path=f"/tmp/shots/nomenu_{tag.replace(' ','_')}_{m}.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
