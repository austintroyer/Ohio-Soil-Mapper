# Sign & finalize end to end: signature/stamp pictures, one Sign button, signing with no signal, no report numbers, no lock (edit after signing, Sign again replaces the PDF), signed PDFs kept + synced, job status.
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>; test pictures from tests/make_sig_imgs.py in /tmp/testimg
import asyncio, subprocess, re, sys
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; SH = "/home/claude/shots/"; OUT = "/tmp/signtest/"
subprocess.run(["mkdir", "-p", OUT, SH])
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):   # is the element really visible (not under another panel)?
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
async def device(b, user, mob=True, w=390, h=844):
  ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob, accept_downloads=True); pg = await ctx.new_page(); errs=[]
  pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache'); localStorage.setItem('osm1-testuser','{user}'); localStorage.setItem('osm1-nohome','1')")
  await pg.reload(); await pg.wait_for_timeout(900); return pg, errs
async def pdf_text(pg, sel_or_fn, name):
  async with pg.expect_download() as d: await sel_or_fn()
  dl = await d.value; path = OUT + name; await dl.save_as(path)
  txt = subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True).stdout
  imgs = subprocess.run(["pdfimages", "-list", path], capture_output=True, text=True).stdout
  subprocess.run(["pdftoppm", "-r", "110", "-png", "-f", "1", "-l", "1", path, OUT + name.replace(".pdf", "")])
  return dl.suggested_filename, txt, imgs
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    A, ea = await device(b, "signer")
    tap = A.tap
    # a job with one test hole
    await A.evaluate("document.querySelector('#topBar [data-mode=\"evaluate\"]').click()"); await A.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await A.wait_for_timeout(150)
    await tap("#evHole"); await A.wait_for_selector("#hnDlg:not([hidden])"); await tap("#hnAdd"); await A.wait_for_selector("#logDlg:not([hidden])"); await tap("#logClose"); await A.wait_for_timeout(200)
    await A.evaluate("""(()=>{const H=__osm.items.filter(i=>i.type==='pin');const row=(hz,t,b,m,tex,cl)=>({hz,top:t,bot:b,matrix:m,conc:'',depl:'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
      H[0].field.hz=[row('Ap','0','9','10YR 4/3','sil','20'),row('Bt1','9','22','10YR 5/4','sicl','32'),row('Bt2','22','40','10YR 5/4','sicl','34')];
      H[0].field.lim={pswt:{v:'22',note:'depletions',set:true}};
      Object.assign(__osm.meta,{name:'Test Job One',address:'1 Test Rd',address2:'Testville, OH 44000',client:'Test Applicant',county:'Wayne',township:'Test',parcel:'00-000'});
      __osm.commit(__osm.snap());})()""")
    await A.wait_for_timeout(600)
    # Review: the Sign button is there and on top
    await A.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await A.wait_for_selector("#finView:not([hidden])"); await A.wait_for_timeout(400)
    check(await A.evaluate(topmost("#signFab")), "Review shows a visible Sign & finalize button")
    check(await A.evaluate("document.getElementById('finBar').hidden") and not await A.evaluate("!!document.querySelector('[data-sb=\"draft\"]')"), "not signed yet: no top bar, no draft PDF (user, 2026-12-04)")
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(300)
    blk = await A.evaluate("[...document.querySelectorAll('.sglist.blk .sgl')].map(e=>e.textContent)")
    print("  blockers:", blk)
    nsign = await A.evaluate("[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden'&&/^Sign/.test(b.textContent.trim())).length")
    check(nsign == 1, f"with the Sign & finalize panel open there's only one Sign button ({nsign})")
    check(not any("Sign in" in x or "signal" in x.lower() for x in blk), "no sign-in / no-signal blocker")
    check(any("signature" in x for x in blk) and any("stamp" in x for x in blk) and any("name" in x for x in blk), "check blocks signing without name / signature / stamp")
    check(await A.evaluate("document.getElementById('signGo').disabled"), "Sign button disabled while something blocks it")
    await A.screenshot(path=SH+"sign_check_blocked_phone.png")
    # Settings: profile, signature and stamp pictures, next report number
    await A.evaluate("[...document.querySelectorAll('[data-go=\"settings\"]')][0].click()"); await A.wait_for_selector("#profDlg:not([hidden])"); await A.wait_for_timeout(500)
    await A.fill('#profBody [data-p="name"]', "Test Evaluator"); await A.fill('#profBody [data-p="cert"]', "SE-0000")
    await A.evaluate("openSettings('sig')"); await A.wait_for_timeout(300)   # Settings → Evaluator Profile → Signature & Stamp
    for k, f in [("sig", "/tmp/testimg/signature.jpg"), ("stamp", "/tmp/testimg/stamp.jpg")]:
      async with A.expect_file_chooser() as fc: await A.evaluate(f"document.querySelector('[data-img=\"{k}\"]').click()")
      await (await fc.value).set_files(f); await A.wait_for_timeout(1500)
    pf = await A.evaluate("(()=>{const p=JSON.parse(localStorage.getItem('osm1-evaluator'));return {sig:p.sigImg&&[p.sigImg.w,p.sigImg.h,p.sigImg.src.length],stamp:p.stampImg&&[p.stampImg.w,p.stampImg.h,p.stampImg.src.length]}})()")
    print("  pictures (w, h, size):", pf, "|", await A.inner_text("#imgMsg"))
    check(pf["sig"] and pf["stamp"], "signature and stamp pictures saved")
    # paper removed: the picture's corners are see-through, the ink isn't
    alpha = await A.evaluate("""(async()=>{const p=JSON.parse(localStorage.getItem('osm1-evaluator'));const out={};for(const k of ['sigImg','stampImg']){const im=new Image();im.src=p[k].src;await im.decode();
      const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let clear=0,ink=0;
      for(let i=3;i<d.length;i+=4){if(d[i]<10)clear++;if(d[i]>200)ink++;}out[k]=[Math.round(100*clear/(d.length/4)),Math.round(100*ink/(d.length/4))];}return out})()""")
    print("  % see-through / % solid ink:", alpha)
    check(alpha["sigImg"][0] > 60 and alpha["sigImg"][1] > 2 and alpha["stampImg"][0] > 40, "paper taken out of the pictures (mostly see-through, ink kept)")
    await A.fill('#profBody [data-p="stampText"]', "Certified Soil Evaluator\nSE-0000 · Test County")
    check(not await A.evaluate("!!document.querySelector('#profTabs [data-sid=numbers]')"), "no Report Numbers section in Settings (user, 2026-12-04)")
    await A.evaluate("openSettings('sig')"); await A.wait_for_timeout(200); await A.evaluate("document.getElementById('imgMsg').scrollIntoView()"); await A.screenshot(path=SH+"settings_sig_phone.png")
    await A.evaluate("openSettings('sig')"); await A.wait_for_timeout(200)
    await A.evaluate("document.querySelector('.sgbtns [data-img]').scrollIntoView({block:'center'})"); await A.wait_for_timeout(200)
    check(await A.evaluate(topmost(".sgbtns [data-img]")), "Replace signature / stamp button visible in Settings")
    await tap("#profClose"); await A.wait_for_timeout(300)
    # sign
    await A.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await A.wait_for_timeout(300)
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(400)
    warn = await A.evaluate("[...document.querySelectorAll('.sglist:not(.blk) .sgl')].map(e=>e.textContent)")
    print("  warnings:", warn)
    check(not await A.evaluate("document.querySelector('.sglist.blk')") and any("soil map" in x for x in warn), "only warnings left (no soil map)")
    await A.screenshot(path=SH+"sign_check_ok_phone.png")
    await A.context.set_offline(True)   # no signal on site: signing still works (user, 2026-12-04)
    A.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await tap("#signGo"); await A.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000)
    rep = await A.evaluate("__osm.meta.report"); print("  report:", rep)
    check(rep["state"] == "signed" and "no" not in rep, "signed with no signal, no report number")
    await A.context.set_offline(False)
    await A.screenshot(path=SH+"signed_phone.png")
    ov = await A.evaluate("(()=>{const e=document.querySelectorAll('#finPages .fin .fsg');return [e.length,[...e].map(i=>i.complete&&i.naturalWidth>0)]})()")
    check(ov[0] >= 2 and all(ov[1]), f"Review shows the signature and stamp on the form right after signing (user, 2026-12-04) {ov}")
    check(await A.evaluate(topmost("#signDl")) and await A.evaluate(topmost("#signMail")), "signed panel: Download PDF and Email buttons")
    await A.evaluate("localStorage.setItem('osm1-contacts', JSON.stringify([{id:'cT',name:'Test Applicant',email:'applicant@example.com'}])); __osm.meta.clientId='cT'")
    # Email: the app's email screen, filled in (To = the applicant, Subject = street + Soil Report), the signed PDF attached
    await tap("#signMail"); await A.wait_for_selector("#mailDlg:not([hidden])"); await A.wait_for_timeout(200)
    mto, msub = await A.input_value("#mlTo"), await A.input_value("#mlSub"); print("  email screen:", mto, "|", msub)
    check(mto == "applicant@example.com" and msub == "1 Test Rd Soil Report" and await A.evaluate(topmost("#mlSend")), "Email in the signed panel opens the email screen: To = the applicant, subject = street + Soil Report")
    await tap("#mlX"); await A.wait_for_timeout(200)
    fn, txt, imgs = await pdf_text(A, lambda: A.evaluate("document.getElementById('signDl').click()"), "signed1.pdf")
    print("  file:", fn); nimg = len([l for l in imgs.splitlines()[2:] if l.strip()])
    check(not re.search(r"Report \d{4}-\d{4}", txt) and "DRAFT" not in txt and "Signed" not in txt and "Certified Soil Evaluator" in txt, "PDF has the stamp wording — no report number, no 'Signed <date>' note")
    check(nimg >= 4, f"PDF has the signature + stamp pictures (with see-through masks): {nimg} images")
    await tap("#signX"); await A.wait_for_timeout(300)
    # signed, still editable
    check(await A.evaluate(topmost("#finBar")) and "Signed" in await A.inner_text("#finBar"), "Review shows the Signed bar on top")
    check(await A.evaluate("document.querySelectorAll('.fin .sgo').length") == 0, "Review pages aren't covered by a locked overlay")
    # signed, nothing changed: no re-sign; Download and Email right there (user, 2026-12-04)
    fab = await A.evaluate("(()=>{const f=document.getElementById('signFab');return [f.textContent.trim(),f.disabled]})()")
    check(fab == ["No changes to update", True], f"signed and unchanged: the button says No changes to update and can't be tapped ({fab})")
    # moving / zooming the map isn't a change (user, 2026-12-04)
    await A.evaluate("document.querySelector('#finX').click()"); await A.wait_for_timeout(300)
    for k in range(3):
      await A.mouse.move(200, 500); await A.mouse.down(); await A.mouse.move(260, 560, steps=6); await A.mouse.up(); await A.wait_for_timeout(500)
    await A.evaluate("__osm.view={...__osm.view, z:__osm.view.z+1}"); await A.wait_for_timeout(1200)
    await A.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await A.wait_for_timeout(500)
    fab = await A.evaluate("(()=>{const f=document.getElementById('signFab');return [f.textContent.trim(),f.disabled]})()")
    check(fab == ["No changes to update", True], f"after dragging and zooming the map: still No changes to update ({fab})")
    # the app saving the job for no-signal use by itself isn't a change (found in the evening check, 2026-12-04)
    await A.evaluate("__osm.meta.offlineAt = Date.now(); renderSignBar()")
    fab = await A.evaluate("(()=>{const f=document.getElementById('signFab');return [f.textContent.trim(),f.disabled]})()")
    check(fab == ["No changes to update", True], f"after the app saves the job for offline use: still No changes to update ({fab})")
    # adding a test hole and deleting it again isn't a change either (user, 2026-12-04)
    await A.evaluate("document.querySelector('#finX').click()"); await A.wait_for_timeout(300)
    await A.evaluate("document.querySelector('#topBar [data-mode=\"evaluate\"]').click()"); await A.wait_for_timeout(300)
    await tap("#evHole"); await A.wait_for_selector("#hnDlg:not([hidden])"); await tap("#hnAdd"); await A.wait_for_selector("#logDlg:not([hidden])"); await A.wait_for_timeout(2500); await tap("#logClose"); await A.wait_for_timeout(500)
    n2 = await A.evaluate("__osm.items.filter(i=>i.kind==='hole').length")
    await A.evaluate("deleteItem(__osm.items.filter(i=>i.kind==='hole').at(-1).id, true)"); await A.wait_for_timeout(800)
    await A.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await A.wait_for_timeout(500)
    fab = await A.evaluate("(()=>{const f=document.getElementById('signFab');return [f.textContent.trim(),f.disabled]})()")
    check(n2 == 2 and fab == ["No changes to update", True], f"after adding a test hole and deleting it: still No changes to update ({n2}, {fab})")
    check(await A.evaluate(topmost("#rvDl")) and await A.evaluate(topmost("#rvMail")), "Download PDF and Email buttons right on Review")
    fn0, _, _ = await pdf_text(A, lambda: A.evaluate("document.getElementById('rvDl').click()"), "signed_rv.pdf"); check(fn0.endswith("_soil_report_signed.pdf"), f"Review's Download PDF gives the signed report ({fn0})")
    await tap("#rvMail"); await A.wait_for_selector("#mailDlg:not([hidden])"); await A.wait_for_timeout(200)
    check("signed" in await A.inner_text("#mailDlg"), "Review's Email opens the email screen with the signed PDF attached"); await tap("#mlX"); await A.wait_for_timeout(200)
    await A.screenshot(path=SH+"review_signed_phone.png")
    await A.evaluate("document.querySelector('.ff').click()"); await A.wait_for_timeout(200)
    check(not await A.evaluate("document.getElementById('finEd').hidden"), "tapping a value on a signed report still opens the editor")
    await A.keyboard.press("Escape"); await A.wait_for_timeout(150)
    await A.evaluate("document.querySelector('#topBar [data-mode=\"job\"]').click()"); await A.wait_for_selector("#jobDlg:not([hidden])")
    check(not await A.evaluate("[...document.querySelectorAll('#jobBody input')].every(i=>i.disabled)"), "Job info can still be changed after signing")
    await tap("#jobDone"); await A.wait_for_timeout(200)
    # signing doesn't lock (user, 2026-12-04): edit freely, Sign again keeps the number
    await A.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await A.wait_for_timeout(300)
    check("Download" not in await A.inner_text("#finBar") and "Unlock" not in await A.inner_text("#finBar") and "revision" not in (await A.inner_text("#finBar")).lower(), "signed bar: no Download up in the corner, nothing to unlock")
    check("Email" not in await A.inner_text("#finBar") and not await A.evaluate("!!document.getElementById('sendDlg')"), "no Email report anywhere (user: removed for now)")
    await A.evaluate("(()=>{const H=__osm.items.find(i=>i.type==='pin');H.field.hz[2].cons='fi';__osm.commit(__osm.snap());})()"); await A.wait_for_timeout(500)
    await A.evaluate("document.querySelector('#topBar [data-mode=\"job\"]').click()"); await tap("#jobDone"); await A.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await A.wait_for_timeout(300)
    check(await A.evaluate(topmost("#signFab")) and (await A.inner_text("#signFab")).strip() == "Re-sign & update" and "Changed since it was signed" in await A.inner_text("#finBar"), "after a change: Re-sign & update, and the bar says it changed since signing")
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(300)
    check(not await A.evaluate("!!document.getElementById('signReason')"), "no revision reason asked")
    A.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await tap("#signGo"); await A.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000)
    fn2, txt2, _ = await pdf_text(A, lambda: A.evaluate("document.getElementById('signDl').click()"), "signed2.pdf")
    print("  file:", fn2)
    check("Revision" not in txt2 and not re.search(r"Report \d{4}-\d{4}", txt2), "re-signed PDF: no number, no revision wording")
    check(len(await A.evaluate("__osm.meta.report.versions")) == 1, "only the latest signed PDF kept")
    await tap("#signX"); await A.wait_for_timeout(200)
    # account: backup + status on the Jobs page
    await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(500); await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(500)
    srv = await A.evaluate("fetch('/api/jobs',{headers:{authorization:'Bearer test:signer'}}).then(r=>r.json())")
    print("  account:", [(j["name"], j["reps"]) for j in srv["jobs"]])
    check(any(j["reps"] for j in srv["jobs"]), "signed PDF backed up to the account")
    await tap("#finX"); await A.wait_for_timeout(300); await tap("#topJobs"); await A.wait_for_selector("#jobsPage:not([hidden])"); await A.wait_for_timeout(300)
    st = await A.evaluate("[...document.querySelectorAll('.jst')].map(e=>e.textContent)"); print("  job tags:", st)
    # a completed job opens on Review (user, 2026-12-04)
    jid = await A.evaluate("__osm.meta.jobId")
    await A.evaluate(f"document.querySelector('#jobsBody [data-jo=\"{jid}\"]').click()"); await A.wait_for_timeout(900)
    check(await A.evaluate("document.body.dataset.mode") == "finalize" and await A.evaluate(topmost("#signFab")), "opening a completed job goes straight to Review")
    await tap("#finX"); await A.wait_for_timeout(300); await tap("#topJobs"); await A.wait_for_selector("#jobsPage:not([hidden])"); await A.wait_for_timeout(300)
    check("Completed" in st and not any("0001" in s for s in st), "job card shows Completed (no number)")
    await A.screenshot(path=SH+"jobs_status_phone.png")
    check(await A.evaluate(topmost('#jobsFilt [data-f="done"]')), "status filter visible")
    # second device on the same account gets the job, its status and the signed PDFs
    B, eb = await device(b, "signer", mob=False, w=1400, h=900)
    await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(1200)
    await B.click("#brandJobs"); await B.wait_for_selector("#jobsPage:not([hidden])"); await B.wait_for_timeout(300)
    await B.click('#jobsFilt [data-f="done"]'); await B.wait_for_timeout(100)
    names = await B.evaluate("[...document.querySelectorAll('#jobsBody .jobcard b')].map(e=>e.textContent)"); print("  device B completed:", names)
    check(names == ["Test Job One"], "other device: job listed under Completed")
    await B.fill("#jobsQ", "test job"); await B.wait_for_timeout(100)
    check(await B.evaluate("document.querySelectorAll('#jobsBody .jobcard').length") == 1, "search by name finds it")
    await B.screenshot(path=SH+"jobs_status_desktop.png")
    await B.click(".jobcard [data-jrep]"); await B.wait_for_selector("#jrDlg:not([hidden])"); await B.wait_for_timeout(800)
    await B.screenshot(path=SH+"review_signed_desktop.png")
    check(await B.evaluate(topmost('#jrDlg [data-jr="dl"]')), "desktop: the completed job's report button opens it, Download visible")
    fnB, txtB, _ = await pdf_text(B, lambda: B.evaluate("document.querySelector('#jrDlg [data-jr=\"dl\"]').click()"), "signed_deviceB.pdf")
    check("Certified Soil Evaluator" in txtB and "Revision" not in txtB, "other device can download the signed report from the account")
    await B.screenshot(path=SH+"settings_sig_desktop.png")
    print("errors:", ea, eb)
    if ea or eb: fails.append("page errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
