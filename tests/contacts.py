# Contacts: add / edit, call-text-email buttons, pick as "Report goes to" on a job, the contact lists the job, synced to another device.
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
async def device(b, user, mob, home=False):
  ctx = await b.new_context(viewport={"width":390 if mob else 1400,"height":844 if mob else 900}, is_mobile=mob, has_touch=mob)
  pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); localStorage.setItem('osm1-testuser','{user}')" + ("" if home else "; localStorage.setItem('osm1-nohome','1')"))
  await pg.reload(); await pg.wait_for_timeout(900); return pg, errs
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    A, ea = await device(b, "ctuser", True)
    await A.evaluate("Object.assign(__osm.meta,{name:'Contact Job',address:'5 Sample Ave'}); __osm.commit(__osm.snap())"); await A.wait_for_timeout(600)
    await A.tap("#topJobs"); await A.wait_for_selector("#jobsPage:not([hidden])")
    check(await A.evaluate(topmost("#jobsCt")), "Jobs page: Contacts button visible")
    await A.tap("#jobsCt"); await A.wait_for_selector("#ctDlg:not([hidden])")
    check(await A.inner_text("#ctT") == "Clients" and await A.inner_text("#ctNew") == "+ New client" and await A.evaluate("document.querySelector('#fileMenu [data-act=\"contacts\"]').textContent") == "Clients", "called Clients everywhere (user)")
    await A.tap("#ctNew"); await A.wait_for_selector("#ceDlg:not([hidden])")
    check(not await A.evaluate("!!document.getElementById('ce_company')") and "Name / company" in await A.inner_text("#ceDlg"), "one Name / company box, no Company box"); await A.fill("#ce_name", "Example Design Co")
    await A.fill("#ce_email", "pat@example"); await A.tap("#ceGo"); await A.wait_for_timeout(100)
    check(not await A.is_hidden("#ceMsg"), "a bad email address is caught")
    await A.fill("#ce_email", "pat@example.com"); await A.fill("#ce_phone", "(330) 555-0177"); await A.tap("#ceGo"); await A.wait_for_timeout(200)
    acts = await A.evaluate("[...document.querySelectorAll('.ctacts a, .ctacts button')].map(a=>a.textContent.trim())"); print("  actions:", acts)
    check(acts == ["Edit"], "no Call / Text / Email buttons — contacts are for filling in jobs (user)")
    await A.screenshot(path=SH+"contacts_phone.png")
    await A.tap("#ctX"); await A.tap(".jobcard"); await A.wait_for_timeout(400)
    await A.tap('#topBar [data-mode="job"]'); await A.wait_for_selector("#jobDlg:not([hidden])")
    await A.evaluate("document.querySelector('[data-rg=\"pick\"]').scrollIntoView()")
    check(await A.evaluate(topmost('[data-rg="pick"]')), "Job info: Pick contact visible")
    await A.tap('[data-rg="pick"]'); await A.wait_for_selector("#ctDlg:not([hidden])"); await A.tap("[data-ctpick]"); await A.wait_for_timeout(300)
    dn = await A.evaluate("__osm.meta.designerName"); print("  designer:", dn, "| job info open:", not await A.is_hidden("#jobDlg"))
    check(dn == "Example Design Co" and not await A.is_hidden("#jobDlg"), "picked as “Report goes to”, back on Job info")
    await A.evaluate("document.querySelector('.rgrow').scrollIntoView()"); await A.screenshot(path=SH+"jobinfo_contact_phone.png")
    await A.tap("#jobDone"); await A.wait_for_timeout(500)
    await A.evaluate("document.querySelector('#fileMenu [data-act=\"contacts\"]').click()"); await A.wait_for_selector("#ctDlg:not([hidden])"); await A.wait_for_timeout(200)
    await A.tap(".cthead"); await A.wait_for_timeout(200)
    check("Contact Job" in await A.inner_text(".ctjobs"), "the contact lists the job")
    await A.fill("#ctQ", "5550177"); await A.wait_for_timeout(100); check(await A.evaluate("document.querySelectorAll('.ctcard').length") == 1, "search contacts by phone")
    for _ in range(3): await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(700)
    B, eb = await device(b, "ctuser", False, home=True)
    await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(1000)
    await B.click("#jobsCt"); await B.wait_for_selector("#ctDlg:not([hidden])"); await B.wait_for_timeout(200)
    names = await B.evaluate("[...document.querySelectorAll('.ctn b')].map(e=>e.textContent)")
    check(names == ["Example Design Co"], "contacts on the other device after signing in")
    await B.screenshot(path=SH+"contacts_desktop.png")
    check(await B.evaluate(topmost("#ctNew")), "desktop: New contact button visible")
    print("errors:", ea, eb)
    if ea or eb: fails.append("page errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
