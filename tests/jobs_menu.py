# Jobs page (user, 2026-12-04): no separate Delete / Duplicate buttons on a job — one ⋯ button opens a small menu: Rename, Duplicate, Delete (asks first).
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
NAMES = "[...document.querySelectorAll('#jobsBody [data-jo] b')].map(b=>b.textContent)"
INSIDE = "(()=>{const r=document.getElementById('jobMenu').getBoundingClientRect();if(!r.width)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&!!t&&document.getElementById('jobMenu').contains(t)?[Math.round(r.width),Math.round(r.height)]:false})()"
async def make(pg, name):
  await pg.click("#jobsNew"); await pg.fill("#jnIn", name); await pg.click("#jnGo"); await pg.wait_for_timeout(500)
  await pg.evaluate("__osm.openJobs ? __osm.openJobs() : document.getElementById('topJobs').click()"); await pg.wait_for_timeout(400)
  if not await pg.is_visible("#jobsPage"):
    for sel in ["#topJobs", "#oJobs", "#jobsBtn"]:
      if await pg.is_visible(sel): await pg.click(sel); break
    await pg.wait_for_timeout(400)
async def menu(pg, name):
  await pg.evaluate(f"[...document.querySelectorAll('#jobsBody [data-jo]')].find(c=>c.querySelector('b').textContent==={name!r}).querySelector('[data-jm]').click()"); await pg.wait_for_timeout(200)
async def run(b, W, H, tag, touch, view):
  ctx = await b.new_context(viewport={"width":W,"height":H}, is_mobile=touch, has_touch=touch); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
  dialogs=[]; pg.on("dialog", lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
  await pg.goto("http://localhost:8765/"); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-county','Wayne'); localStorage.setItem('osm1-jobsview','{view}'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(1500)
  for n in ["Alpha", "Bravo", "Charlie"]: await make(pg, n)
  check(await pg.is_visible("#jobsPage"), f"{tag}: Jobs page open ({await pg.evaluate(NAMES)})")
  old = await pg.evaluate("document.querySelectorAll('#jobsBody [data-jd],#jobsBody [data-jdup]').length"); dots = await pg.evaluate("document.querySelectorAll('#jobsBody [data-jm]').length")
  check(old == 0 and dots == 3, f"{tag}: no Delete/Duplicate buttons, one ⋯ per job ({old}, {dots})")
  await menu(pg, "Bravo"); size = await pg.evaluate(INSIDE)
  items = await pg.evaluate("[...document.querySelectorAll('#jobMenu button')].map(b=>b.textContent)")
  check(bool(size) and size[0] <= 260 and size[1] <= 210, f"{tag}: the menu is small and fully on screen, not covered ({size})")
  check(items == ["Rename", "Documents", "Duplicate", "Delete…"], f"{tag}: menu has Rename, Documents, Duplicate, Delete ({items})")
  await pg.screenshot(path=f"/tmp/shots/jobmenu_{tag.replace(' ','_')}.png")
  # rename a job that isn't open
  await pg.click('#jobMenu [data-a="rename"]'); await pg.wait_for_timeout(200)
  check(await pg.is_visible("#jnDlg") and await pg.input_value("#jnIn") == "Bravo", f"{tag}: Rename asks for the new name")
  await pg.fill("#jnIn", "Bravo Farm"); await pg.click("#jnGo"); await pg.wait_for_timeout(500)
  check("Bravo Farm" in await pg.evaluate(NAMES) and await pg.evaluate("__osm.meta.name") == "Charlie", f"{tag}: renamed in the list; the open job is untouched ({await pg.evaluate(NAMES)})")
  # duplicate
  await menu(pg, "Alpha"); await pg.click('#jobMenu [data-a="dup"]'); await pg.wait_for_timeout(600)
  check("Alpha (copy)" in await pg.evaluate(NAMES), f"{tag}: Duplicate adds a copy")
  # delete asks first; Cancel keeps it
  await menu(pg, "Alpha (copy)"); await pg.click('#jobMenu [data-a="del"]'); await pg.wait_for_timeout(300)
  q = await pg.evaluate("document.getElementById('jobDelDlg').innerText")
  box = await pg.evaluate("(()=>{const b=document.querySelector('#jobDelDlg .dbox').getBoundingClientRect(),ok=document.querySelector('#jobDelDlg [data-a=yes]').getBoundingClientRect(),t=document.elementFromPoint(ok.left+ok.width/2,ok.top+ok.height/2);return {dx:Math.round(b.left+b.width/2-innerWidth/2),dy:Math.round(b.top+b.height/2-innerHeight/2),w:Math.round(b.width),btn:Math.round(ok.height),seen:!!t&&t.closest('[data-a=yes]')!==null}})()")
  check("Delete “Alpha (copy)”?" in q and await pg.is_hidden("#jobMenu"), f"{tag}: Delete asks first, in its own box")
  check(abs(box["dx"]) < 4 and abs(box["dy"]) < 4 and box["w"] >= min(W - 40, 480) and box["btn"] >= 52 and box["seen"], f"{tag}: the box is big and in the middle of the screen ({box})")
  await pg.screenshot(path=f"/tmp/shots/jobmenu_del_{tag.replace(' ','_')}.png")
  await pg.click('#jobDelDlg [data-a="no"]'); await pg.wait_for_timeout(300)
  check("Alpha (copy)" in await pg.evaluate(NAMES) and await pg.is_hidden("#jobDelDlg"), f"{tag}: Cancel keeps the job")
  await menu(pg, "Alpha (copy)"); await pg.click('#jobMenu [data-a="del"]'); await pg.wait_for_timeout(300); await pg.click('#jobDelDlg [data-a="yes"]'); await pg.wait_for_timeout(600)
  check("Alpha (copy)" not in await pg.evaluate(NAMES), f"{tag}: confirming deletes it ({await pg.evaluate(NAMES)})")
  # tapping elsewhere closes the menu
  await menu(pg, "Alpha"); await pg.mouse.click(5, H - 5); await pg.wait_for_timeout(200)
  check(await pg.is_hidden("#jobMenu"), f"{tag}: tapping elsewhere closes the menu")
  check(not errs and not dialogs, f"{tag}: no errors / browser pop-ups {errs} {dialogs}")
  await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for W,H,tag,touch,view in [(820,1180,"tablet grid",True,"grid"),(1180,820,"tablet list",True,"table"),(390,844,"phone",True,"grid"),(1400,900,"computer list",False,"table"),(1400,900,"computer grid",False,"grid")]:
      await run(b, W, H, tag, touch, view)
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
