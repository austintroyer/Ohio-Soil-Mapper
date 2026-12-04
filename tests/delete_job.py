# Deleting a job takes one delete, signed in or not (user: "why do I always have to delete jobs twice"), and stays deleted on other devices.
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def device(b, user, w=1400, mob=False):
  ctx = await b.new_context(viewport={"width": w, "height": 900 if not mob else 844}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); indexedDB.deleteDatabase('osm-jobs'); {'' if not user else f'localStorage.setItem(\"osm1-testuser\",\"{user}\");'}"); await pg.reload(); await pg.wait_for_timeout(900); return pg, errs
async def make_jobs(pg, names, mob=False):
  tap = pg.tap if mob else pg.click
  for n in names:
    if not await pg.is_visible("#jobsPage"): await pg.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await pg.wait_for_timeout(300)
    await tap("#jobsNew"); await pg.fill("#jnIn", n); await tap("#jnGo"); await pg.wait_for_timeout(400); await (pg.wait_for_timeout(1) if mob else tap('#oTop [data-mode="map"]')); await pg.wait_for_timeout(200)
    if mob: await tap("#jobDone")
    await pg.wait_for_timeout(600)
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await pg.wait_for_timeout(400)
names = lambda pg: pg.evaluate("[...document.querySelectorAll('#jobsBody [data-jo] b')].map(b=>b.textContent)")
async def delete(pg, name):
  await pg.evaluate(f"[...document.querySelectorAll('#jobsBody [data-jo]')].find(c=>c.innerText.includes('{name}')).querySelector('[data-jm]').click()"); await pg.wait_for_timeout(200)
  await pg.click('#jobMenu [data-a="del"]'); await pg.wait_for_timeout(300); await pg.click('#jobDelDlg [data-a="yes"]'); await pg.wait_for_timeout(600)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, user in [("signed in", "deluser"), ("not signed in", None)]:
      A, ea = await device(b, user)
      await make_jobs(A, ["Job One", "Job Two", "Job Three"])
      if user:
        for _ in range(2): await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(600)
      await delete(A, "Job Two")
      check("Job Two" not in await names(A), f"{tag}: gone right after one delete")
      if user:
        for _ in range(3): await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(700)
        await A.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()") if not await A.is_visible("#jobsPage") else None
        await A.wait_for_timeout(300)
        n = await names(A); print(" ", tag, "after backing up:", n)
        check("Job Two" not in n, f"{tag}: still gone after the backup runs")
        B, eb = await device(b, user)
        await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(1200)
        if not await B.is_visible("#jobsPage"): await B.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await B.wait_for_timeout(300)
        nb = await names(B); print(" ", tag, "other device:", nb)
        check("Job Two" not in nb and "Job One" in nb, f"{tag}: not on the other device either")
        await delete(B, "Job Three"); 
        for _ in range(2): await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(700)
        for _ in range(2): await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(700)
        if not await A.is_visible("#jobsPage"): await A.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()")
        await A.wait_for_timeout(300); n = await names(A); print(" ", tag, "deleted on the other device:", n)
        check(n == ["Job One"] or set(n) == {"Job One"}, f"{tag}: a job deleted on another device goes away here too")
        if eb: fails.append("errors B")
      else:
        await A.reload(); await A.wait_for_timeout(800); check("Job Two" not in await names(A), f"{tag}: still gone after reopening the app")
      if ea: fails.append(tag + " errors"); print(ea)
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
