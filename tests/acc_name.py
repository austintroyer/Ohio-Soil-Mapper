# Signed in: tapping your name at the bottom of the side menu opens Settings → Account (user, 2026-12-04). Tablet both ways.
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <db>
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-testuser','accname'); localStorage.setItem('osm1-evaluator', JSON.stringify({name:'Test Evaluator'}))"); await pg.reload(); await pg.wait_for_timeout(1500)
      if await pg.evaluate("document.getElementById('jobsPage').hidden"): await pg.evaluate("document.getElementById('topJobs').click()"); await pg.wait_for_timeout(500)
      acc = await pg.evaluate(f"(()=>{{const e=document.getElementById('jsAcc');return [e.textContent, ({VIS})(e.querySelector('b')||e)]}})()")
      check("Test Evaluator" in acc[0] and acc[1], f"{tag}: your name shows at the bottom of the side menu ({acc})")
      await pg.tap("#jsAcc b"); await pg.wait_for_timeout(400)
      st = await pg.evaluate("[!document.getElementById('profDlg').hidden, [...document.querySelectorAll('#profTabs [aria-selected=true]')].map(b=>b.textContent)]")
      check(st[0] and st[1] == ["Account"] and "Signed in as" in await pg.inner_text("#profBody"), f"{tag}: tapping it opens Settings → Account ({st})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
