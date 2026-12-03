# Documents area: add files to a job, backed up to the account, opened on another device, deleted everywhere.
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>
import asyncio, os
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
os.makedirs("/tmp/docfiles", exist_ok=True)
open("/tmp/docfiles/site plan.pdf", "wb").write(b"%PDF-1.4\n% made-up site plan for tests\n" + os.urandom(30000))
open("/tmp/docfiles/permit.jpg", "wb").write(b"\xff\xd8\xff" + os.urandom(50000))
async def device(b, user, mob):
  ctx = await b.new_context(viewport={"width":390 if mob else 1400,"height":844 if mob else 900}, is_mobile=mob, has_touch=mob, accept_downloads=True)
  pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache'); localStorage.setItem('osm1-testuser','{user}'); localStorage.setItem('osm1-nohome','1')")
  await pg.reload(); await pg.wait_for_timeout(900); return pg, errs
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    A, ea = await device(b, "docuser", True)
    await A.evaluate("Object.assign(__osm.meta,{name:'Docs Job',address:'3 Sample St'}); __osm.commit(__osm.snap())"); await A.wait_for_timeout(600)
    await A.tap('#topBar [data-mode="job"]'); await A.wait_for_selector("#jobDlg:not([hidden])")
    check(not await A.evaluate("!!document.querySelector('#jobDlg #jobDocs')"), "Job info has no Documents button")
    await A.tap("#jobDone"); await A.wait_for_selector("#jobDlg", state="hidden"); await A.wait_for_timeout(300)
    await A.tap("#topMenu"); await A.wait_for_selector("#fileMenu:not([hidden])")
    await A.screenshot(path="/home/claude/shots/docs_menu.png"); check(await A.evaluate(topmost('#fileMenu [data-act=\"docs\"]')), "the ⋯ menu has a visible Documents item")
    await A.tap('#fileMenu [data-act="docs"]'); await A.wait_for_selector("#docDlg:not([hidden])"); await A.wait_for_timeout(300)
    t = await A.inner_text("#docBody"); check("Not signed yet" in t and "No soil map" in t, "empty job: says how to get a signed report and a soil map")
    async with A.expect_file_chooser() as fc: await A.tap('[data-dadd]')
    await (await fc.value).set_files(["/tmp/docfiles/site plan.pdf", "/tmp/docfiles/permit.jpg"]); await A.wait_for_timeout(800)
    names = await A.evaluate("[...document.querySelectorAll('.dname')].map(e=>e.textContent)"); print("  files:", names, "|", await A.inner_text("#docMsg"))
    check(sorted(names) == ["permit.jpg", "site plan.pdf"], "both files listed")
    await A.screenshot(path=SH+"docs_phone.png")
    check(await A.evaluate(topmost("[data-dadd]")), "Add files button visible")
    await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(800); await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(600)
    await A.tap("#docX"); await A.evaluate("document.querySelector('#fileMenu [data-act=\"docs\"]').click()"); await A.wait_for_timeout(400)
    check("backed up" in await A.inner_text("#docBody") and "not backed up" not in await A.inner_text("#docBody"), "files backed up to the account")
    B, eb = await device(b, "docuser", False)
    await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(1000)
    await B.click("#brandJobs"); await B.wait_for_selector("#jobsPage:not([hidden])"); await B.wait_for_timeout(300); await B.click(".jobcard"); await B.wait_for_timeout(500)
    await B.evaluate("document.querySelector('#fileMenu [data-act=\"docs\"]').click()"); await B.wait_for_selector("#docDlg:not([hidden])"); await B.wait_for_timeout(300)
    async with B.expect_download() as d: await B.click('[data-dopen]:near(:text("site plan.pdf"))')
    dl = await d.value; path = await dl.path(); data = open(path, "rb").read()
    check(dl.suggested_filename == "site plan.pdf" and data == open("/tmp/docfiles/site plan.pdf", "rb").read(), "other device opens the file from the account, unchanged")
    await B.screenshot(path=SH+"docs_desktop.png")
    B.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await B.evaluate("[...document.querySelectorAll('[data-ddel]')].find(b=>b.getAttribute('aria-label').includes('permit')).click()"); await B.wait_for_timeout(500)
    await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(800)
    gone = await B.evaluate("fetch('/api/jobs/'+__osm.meta.jobId+'/docs/'+'x',{headers:{authorization:'Bearer test:docuser'}}).then(r=>r.status)")
    left = await B.evaluate("__osm.meta.docs.map(d=>d.name)")
    await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(800)
    check(left == ["site plan.pdf"] and await A.evaluate("__osm.meta.docs.map(d=>d.name)") == ["site plan.pdf"], "a deleted file goes from both devices")
    print("errors:", ea, eb)
    if ea or eb: fails.append("page errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
