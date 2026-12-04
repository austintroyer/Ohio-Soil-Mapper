# needs: node tests/devserver.mjs 8787 <fresh db>
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8787/"
async def device(b, user, mob=True):
  ctx = await b.new_context(viewport={"width":390 if mob else 1400,"height":844 if mob else 900}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field')" + (f"; localStorage.setItem('osm1-testuser','{user}')" if user else "")); await pg.reload(); await pg.wait_for_timeout(900); return pg, errs
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    A, ea = await device(b, "setuser")
    menu = await A.evaluate("[...document.querySelectorAll('#fileMenu button')].filter(b=>!b.hidden).map(b=>b.textContent)")
    print("⋯ menu now:", menu)
    await A.tap("#jobsSet"); await A.wait_for_selector("#profDlg:not([hidden])"); await A.wait_for_timeout(200); await A.tap('#profBody [data-sec="profile"]'); await A.wait_for_timeout(200)
    print("Settings sections:", await A.evaluate("[...document.querySelectorAll('#profBody h4')].map(h=>h.textContent)"))
    await A.screenshot(path="/home/claude/shots/settings_phone.png")
    await A.fill('#profBody [data-p="name"]', "Austin T."); await A.fill('#profBody [data-p="cert"]', "SE-1234"); await A.fill('#profBody [data-p="company"]', "Salt Creek Septic")
    await A.evaluate("localStorage.setItem('osm1-dpi','300')")   # a preference
    await A.tap("#profClose"); await A.wait_for_timeout(300); await A.evaluate("__osm.syncNow()")
    # a second device that already had its own (different) profile before signing in
    B, eb = await device(b, None)
    await B.evaluate("localStorage.setItem('osm1-evaluator', JSON.stringify({name:'Old Name', phone:'330-555-0000'})); localStorage.setItem('osm1-nohome','1')")
    await B.evaluate("localStorage.setItem('osm1-testuser','setuser')"); await B.reload(); await B.wait_for_timeout(900); await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(200)
    prof = await B.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator'))")
    print("device B after signing in:", prof, "| dpi:", await B.evaluate("localStorage.getItem('osm1-dpi')"))
    # B changes the phone number -> A gets it
    await B.evaluate("openSettings('profile')"); await B.wait_for_selector("#profDlg:not([hidden])")
    await B.fill('#profBody [data-p="phone"]', "330-555-7777"); await B.tap("#profClose"); await B.wait_for_timeout(300); await B.evaluate("__osm.syncNow()")
    await A.evaluate("__osm.syncNow()")
    print("device A after B's edit:", await A.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator'))"))
    # New job is only on the Jobs page
    print("New job in ⋯ menu:", await A.evaluate("!!document.querySelector('#fileMenu [data-act=\"new\"]')"), "| errors", ea, eb)
    await b.close()
asyncio.run(main())
