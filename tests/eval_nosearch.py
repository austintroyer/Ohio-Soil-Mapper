# Evaluate has no parcel search bar or search button (user, 2026-12-04); Job info still has it. Tablet + phone; nothing left floating in its place.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
SHOWN = "(s)=>{const e=document.querySelector(s);return !!e&&!!e.getClientRects().length&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden'}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("document.querySelector('[data-mode=\"job\"]')?.click()"); await pg.wait_for_timeout(300)
      if W < 820: await pg.evaluate("openSearch(true)"); await pg.wait_for_timeout(200)
      check(await pg.evaluate(f"({SHOWN})('.search')") or await pg.evaluate(f"({SHOWN})('#searchBtn')"), f"{tag}: Job info still has the search")
      await pg.evaluate("document.querySelector('[data-mode=\"evaluate\"]')?.click()"); await pg.wait_for_timeout(400)
      check(not await pg.evaluate(f"({SHOWN})('.search')") and not await pg.evaluate(f"({SHOWN})('#searchBtn')"), f"{tag}: Evaluate has no search bar or search button")
      check(not await pg.evaluate("document.body.classList.contains('searching')"), f"{tag}: search put away")
      await pg.screenshot(path=f"/home/claude/shots/eval_nosearch_{tag.replace(' ', '_')}.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
