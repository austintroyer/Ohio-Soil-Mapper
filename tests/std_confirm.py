# Settings → Preferences: every "Back to the standard …" button asks first and says what it does (user, 2026-12-04); Cancel changes nothing.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
    cases = [("landuse", "ludef", None, "osm1-landuse", '["Mine"]'), ("matrix", "coldef", "matrix", "osm1-colmatrix", '["10YR 9/9"]'),
             ("holestyle", "hsdef", None, "osm1-holestyle", '{"prefix":"PIT"}'), ("email", "maildef", None, "osm1-mailsubj", "My subject")]
    for sec, act, k, key, val in cases:
      await pg.evaluate(f"localStorage.setItem('{key}', {val!r})"); await pg.evaluate(f"openSettings('{sec}')"); await pg.wait_for_timeout(300)
      sel = f"[data-set={act}]" + (f"[data-k={k}]" if k else "")
      msgs = []
      pg.once("dialog", lambda d: (msgs.append(d.message), asyncio.ensure_future(d.dismiss())))
      await pg.evaluate(f"document.querySelector('{sel}').click()"); await pg.wait_for_timeout(300)
      kept = await pg.evaluate(f"localStorage.getItem('{key}')")
      check(msgs and len(msgs[0]) > 60 and "?" in msgs[0] and kept == val, f"{act}: asks first and explains; Cancel keeps it ({msgs[0][:70] if msgs else None}…)")
      pg.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
      await pg.evaluate(f"document.querySelector('{sel}').click()"); await pg.wait_for_timeout(300)
      check(await pg.evaluate(f"localStorage.getItem('{key}')") is None, f"{act}: OK puts it back to the standard")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
