# needs: node tests/devserver.mjs 8787 <fresh db>
import asyncio, urllib.request
from playwright.async_api import async_playwright
U = "http://localhost:8787/"
async def phone(b, user):
  ctx = await b.new_context(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-testuser','{user}')"); await pg.reload(); await pg.wait_for_timeout(800)
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); return pg, errs
async def names(pg): return sorted(r["name"] for r in await pg.evaluate("__osm.jobsAll()") if not r.get("deleted"))
async def newjob(pg, client, holes):
  await pg.evaluate("document.getElementById('jobsNew').click(); document.getElementById('jnGo').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"job\"]').click()"); await pg.wait_for_selector("#jobDlg:not([hidden])")
  await pg.fill('#jobBody [data-j="client"]', client); await pg.evaluate("v => { __osm.meta.name = v }", client); await pg.tap("#jobDone"); await pg.wait_for_timeout(150)
  for _ in range(holes):
    await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose"); await pg.wait_for_timeout(120)
  await pg.wait_for_timeout(600)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    A, ea = await phone(b, "u1"); B, eb = await phone(b, "u1"); C, ec = await phone(b, "u2")
    print("signed in:", await A.evaluate("__osm.acc.user && __osm.acc.user.id"), "| Jobs page sign-in button hidden:", await A.evaluate("document.getElementById('jobsAcc').hidden"))
    await newjob(A, "Smith Family", 2); await newjob(A, "Jones Farm", 1); await A.evaluate("__osm.syncNow()")
    await B.evaluate("__osm.syncNow()"); print("phone B gets A's jobs:", await names(B), "| other account sees:", await (C.evaluate("__osm.syncNow()")) or await names(C))
    # B opens Smith, adds a hole; A (which has Smith closed) gets it
    await B.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await B.wait_for_selector("#jobsPage:not([hidden])"); await B.wait_for_timeout(200)
    await B.evaluate("[...document.querySelectorAll('#jobsBody .jobrow')].find(r=>r.innerText.includes('Smith')).click()"); await B.wait_for_timeout(400)
    await B.tap("#evHole"); await B.wait_for_selector("#hnDlg:not([hidden])"); await B.tap("#hnAdd"); await B.wait_for_selector("#logDlg:not([hidden])"); await B.tap("#logClose"); await B.wait_for_timeout(600)
    await B.evaluate("__osm.syncNow()"); await A.evaluate("__osm.syncNow()")
    smithA = [r for r in await A.evaluate("__osm.jobsAll()") if r["name"] == "Smith Family"][0]
    print("phone A now has Smith with holes:", [i["label"] for i in smithA["data"]["items"] if i["type"] == "pin"])
    # A is open on Jones; B edits Jones -> A's open job updates on screen
    await B.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await B.wait_for_timeout(200)
    await B.evaluate("[...document.querySelectorAll('#jobsBody .jobrow')].find(r=>r.innerText.includes('Jones')).click()"); await B.wait_for_timeout(400)
    await B.evaluate("document.querySelector('#topBar [data-mode=\"job\"]').click()"); await B.wait_for_selector("#jobDlg:not([hidden])"); await B.fill('#jobBody [data-j="appPhone"]', "330-555-0100"); await B.tap("#jobDone"); await B.wait_for_timeout(600)
    await B.evaluate("__osm.syncNow()"); await A.evaluate("__osm.syncNow()")
    print("A's open job (Jones) phone after B's edit:", await A.evaluate("__osm.meta.appPhone"))
    # offline: A edits with no signal -> stays 'not backed up', then goes up when signal returns
    urllib.request.urlopen("http://localhost:8787/__offline").read()
    await A.evaluate("document.querySelector('#topBar [data-mode=\"job\"]').click()"); await A.wait_for_selector("#jobDlg:not([hidden])"); await A.fill('#jobBody [data-j="parcel"]' if await A.query_selector('#jobBody [data-j="parcel"]') else '#jobBody [data-j="appAddr"]', "12 Field Ln"); await A.tap("#jobDone"); await A.wait_for_timeout(600)
    await A.evaluate("__osm.syncNow()"); st = await A.inner_text("#syncState")
    dirty = [r["name"] for r in await A.evaluate("__osm.jobsAll()") if r.get("dirty")]
    urllib.request.urlopen("http://localhost:8787/__online").read(); await A.evaluate("__osm.syncNow()")
    await B.evaluate("__osm.syncNow()")
    print("offline edit -> status:", repr(st), "| waiting to back up:", dirty, "| after signal B sees:", await B.evaluate("__osm.meta.appAddr"))
    # delete on A -> gone on B
    await A.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await A.wait_for_timeout(200)
    await A.evaluate("[...document.querySelectorAll('#jobsBody .jobrow')].find(r=>r.innerText.includes('Smith')).querySelector('[data-jm]').click()"); await A.wait_for_timeout(200)
    await A.click('#jobMenu [data-a="del"]'); await A.wait_for_timeout(300); await A.click('#jobDelDlg [data-a="yes"]'); await A.wait_for_timeout(500)
    await A.evaluate("__osm.syncNow()"); await B.evaluate("__osm.syncNow()")
    print("after A deletes Smith, B has:", await names(B))
    await A.evaluate("document.querySelector('#fileMenu [data-act=\"jobs\"]').click()"); await A.wait_for_timeout(300); await A.screenshot(path="/home/claude/shots/jobs_synced.png")
    print("errors", ea, eb, ec); await b.close()
asyncio.run(main())
