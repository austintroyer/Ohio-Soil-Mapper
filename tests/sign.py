# Sign & finalize end to end: signature/stamp pictures, report numbers, lock, revision, signed PDFs kept + synced, job status.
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
    await tap('#topBar [data-mode="evaluate"]'); await A.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await A.wait_for_timeout(150)
    await tap("#evHole"); await A.wait_for_selector("#hnDlg:not([hidden])"); await tap("#hnAdd"); await A.wait_for_selector("#logDlg:not([hidden])"); await tap("#logClose"); await A.wait_for_timeout(200)
    await A.evaluate("""(()=>{const H=__osm.items.filter(i=>i.type==='pin');const row=(hz,t,b,m,tex,cl)=>({hz,top:t,bot:b,matrix:m,conc:'',depl:'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
      H[0].field.hz=[row('Ap','0','9','10YR 4/3','sil','20'),row('Bt1','9','22','10YR 5/4','sicl','32'),row('Bt2','22','40','10YR 5/4','sicl','34')];
      H[0].field.lim={pswt:{v:'22',note:'depletions',set:true}};
      Object.assign(__osm.meta,{name:'Test Job One',address:'1 Test Rd',address2:'Testville, OH 44000',client:'Test Applicant',county:'Wayne',township:'Test',parcel:'00-000'});
      __osm.commit(__osm.snap());})()""")
    await A.wait_for_timeout(600)
    # Review: the Sign button is there and on top
    await tap('#topBar [data-mode="finalize"]'); await A.wait_for_selector("#finView:not([hidden])"); await A.wait_for_timeout(400)
    check(await A.evaluate(topmost("#signFab")), "Review shows a visible Sign & finalize button")
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(300)
    blk = await A.evaluate("[...document.querySelectorAll('.sglist.blk .sgl')].map(e=>e.textContent)")
    print("  blockers:", blk)
    check(any("signature" in x for x in blk) and any("stamp" in x for x in blk) and any("name" in x for x in blk), "check blocks signing without name / signature / stamp")
    check(await A.evaluate("document.getElementById('signGo').disabled"), "Sign button disabled while something blocks it")
    await A.screenshot(path=SH+"sign_check_blocked_phone.png")
    # Settings: profile, signature and stamp pictures, next report number
    await A.evaluate("[...document.querySelectorAll('[data-go=\"settings\"]')][0].click()"); await A.wait_for_selector("#profDlg:not([hidden])"); await A.wait_for_timeout(500)
    await A.fill('#profBody [data-p="name"]', "Test Evaluator"); await A.fill('#profBody [data-p="cert"]', "SE-0000")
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
    await A.wait_for_selector("#rnIn"); check(await A.input_value("#rnIn") == "0001", "next report number starts at 0001")
    await A.fill("#rnIn", "0007"); await tap("#rnSave"); await A.wait_for_timeout(400); print("  ", await A.inner_text("#rnMsg"))
    await A.evaluate("document.getElementById('imgMsg').scrollIntoView()"); await A.screenshot(path=SH+"settings_sig_phone.png")
    check(await A.evaluate(topmost("[data-img=\"sig\"]")), "Replace signature button visible in Settings")
    await tap("#profClose"); await A.wait_for_timeout(300)
    # sign
    await tap('#topBar [data-mode="finalize"]'); await A.wait_for_timeout(300)
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(400)
    warn = await A.evaluate("[...document.querySelectorAll('.sglist:not(.blk) .sgl')].map(e=>e.textContent)")
    print("  warnings:", warn)
    check(not await A.evaluate("document.querySelector('.sglist.blk')") and any("soil map" in x for x in warn), "only warnings left (no soil map)")
    await A.screenshot(path=SH+"sign_check_ok_phone.png")
    A.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await tap("#signGo"); await A.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000)
    rep = await A.evaluate("__osm.meta.report"); print("  report:", {k: rep[k] for k in ("no", "rev", "state")})
    check(rep["no"].endswith("-0007") and rep["state"] == "signed", "signed with the next number from the account (…-0007)")
    await A.screenshot(path=SH+"signed_phone.png")
    fn, txt, imgs = await pdf_text(A, lambda: A.evaluate("document.getElementById('signDl').click()"), "signed1.pdf")
    print("  file:", fn); nimg = len([l for l in imgs.splitlines()[2:] if l.strip()])
    check(re.search(r"Report \d{4}-0007", txt) and "Signed" in txt and "Certified Soil Evaluator" in txt, "PDF has the report number, signed date and stamp wording")
    check(nimg >= 4, f"PDF has the signature + stamp pictures (with see-through masks): {nimg} images")
    await tap("#signX"); await A.wait_for_timeout(300)
    # locked
    check(await A.evaluate(topmost("#finBar")) and "Signed" in await A.inner_text("#finBar"), "Review shows the Signed bar on top")
    check(not await A.evaluate("!document.getElementById('signFab').hidden"), "Sign button gone once signed")
    check(await A.evaluate("document.querySelectorAll('.fin .sgo').length") >= 4, "Review pages show signature, stamp and number")
    await A.screenshot(path=SH+"review_signed_phone.png")
    await A.evaluate("document.querySelector('.ff').click()"); await A.wait_for_timeout(200)
    check(await A.evaluate("document.getElementById('finEd').hidden") and "locked" in await A.inner_text("#finMsg"), "tapping a value on a signed report doesn't open the editor")
    check(await A.evaluate(topmost("#finMsg")), "the 'locked' message is visible")
    await tap('#topBar [data-mode="evaluate"]'); await tap("#evHole"); await A.wait_for_timeout(200)
    check(await A.evaluate("document.getElementById('hnDlg').hidden"), "can't add a test hole to a signed report")
    n0 = await A.evaluate("__osm.items.length"); hid = await A.evaluate("__osm.items.find(i=>i.type==='pin').id")
    await A.evaluate(f"__osm.selected; document.dispatchEvent(new Event('x'))")
    await tap('#topBar [data-mode="job"]'); await A.wait_for_selector("#jobDlg:not([hidden])")
    check(await A.evaluate("[...document.querySelectorAll('#jobBody input')].every(i=>i.disabled)"), "Job info is read-only while signed")
    await A.screenshot(path=SH+"jobinfo_locked_phone.png"); await tap("#jobDone"); await A.wait_for_timeout(200)
    # revision
    await tap('#topBar [data-mode="finalize"]'); await A.wait_for_timeout(300)
    await A.evaluate("document.querySelector('[data-sb=\"rev\"]').click()"); await A.wait_for_selector("#revDlg:not([hidden])")
    await A.fill("#revIn", "Designer asked for the Bt2 consistence to be firm"); await tap("#revGo"); await A.wait_for_timeout(300)
    check(await A.evaluate("__osm.meta.report.state") == "revising" and await A.evaluate("!!document.querySelector('[data-sb=\"cancel\"]')"), "revision started; Cancel revision offered while nothing changed")
    await A.screenshot(path=SH+"revision_phone.png")
    await A.evaluate("(()=>{const H=__osm.items.find(i=>i.type==='pin');H.field.hz[2].cons='fi';__osm.commit(__osm.snap());})()"); await A.wait_for_timeout(500)
    await tap('#topBar [data-mode="job"]'); await tap("#jobDone"); await tap('#topBar [data-mode="finalize"]'); await A.wait_for_timeout(300)
    check(not await A.evaluate("!!document.querySelector('[data-sb=\"cancel\"]')"), "Cancel revision gone after a change")
    check(await A.evaluate(topmost("#signFab")) and "revision 2" in (await A.inner_text("#signFab")).lower(), "button now says Sign revision 2")
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(300)
    A.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await tap("#signGo"); await A.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000)
    fn2, txt2, _ = await pdf_text(A, lambda: A.evaluate("document.getElementById('signDl').click()"), "signed2.pdf")
    print("  file:", fn2)
    check("Revision 2" in txt2 and "replaces report" in txt2 and "Designer asked" in txt2, "revised PDF says Revision 2, what it replaces and why")
    await tap("#signX"); await A.wait_for_timeout(200)
    await A.evaluate("document.querySelector('[data-sb=\"list\"]').click()"); await A.wait_for_selector("#repDlg:not([hidden])"); await A.wait_for_timeout(300)
    rows = await A.evaluate("document.querySelectorAll('.replist li').length"); check(rows == 2, f"Signed reports lists both versions ({rows})")
    await A.screenshot(path=SH+"signed_reports_phone.png")
    fn1, txt1, _ = await pdf_text(A, lambda: A.evaluate("document.querySelectorAll('[data-rdl]')[1].click()"), "signed1_again.pdf")
    check("Revision 2" not in txt1 and fn1 == fn.replace(".pdf", ".pdf"), "the first signed version is still kept unchanged")
    await tap("#repX")
    # account: backup + status on the Jobs page
    await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(500); await A.evaluate("__osm.syncNow()"); await A.wait_for_timeout(500)
    srv = await A.evaluate("fetch('/api/jobs',{headers:{authorization:'Bearer test:signer'}}).then(r=>r.json())")
    print("  account:", [(j["name"], j["reps"]) for j in srv["jobs"]])
    check(any(j["reps"] in ("1,2", "2,1") for j in srv["jobs"]), "both signed PDFs backed up to the account")
    await tap("#topJobs"); await A.wait_for_selector("#jobsPage:not([hidden])"); await A.wait_for_timeout(300)
    st = await A.evaluate("[...document.querySelectorAll('.jst')].map(e=>e.textContent)"); print("  job tags:", st)
    check(any("Completed" in s and "0007 Rev. 2" in s for s in st), "job card shows Completed · report number")
    await A.screenshot(path=SH+"jobs_status_phone.png")
    check(await A.evaluate(topmost('#jobsFilt [data-f="done"]')), "status filter visible")
    # second device on the same account gets the job, its status and the signed PDFs
    B, eb = await device(b, "signer", mob=False, w=1400, h=900)
    await B.evaluate("__osm.syncNow()"); await B.wait_for_timeout(1200)
    await B.click("#brandJobs"); await B.wait_for_selector("#jobsPage:not([hidden])"); await B.wait_for_timeout(300)
    await B.click('#jobsFilt [data-f="done"]'); await B.wait_for_timeout(100)
    names = await B.evaluate("[...document.querySelectorAll('#jobsBody .jobcard b')].map(e=>e.textContent)"); print("  device B completed:", names)
    check(names == ["Test Job One"], "other device: job listed under Completed")
    await B.fill("#jobsQ", "0007"); await B.wait_for_timeout(100)
    check(await B.evaluate("document.querySelectorAll('#jobsBody .jobcard').length") == 1, "search by report number finds it")
    await B.screenshot(path=SH+"jobs_status_desktop.png")
    await B.click(".jobcard"); await B.wait_for_timeout(500)
    await B.click('#modeBar [data-mode="finalize"]'); await B.wait_for_timeout(500)
    await B.screenshot(path=SH+"review_signed_desktop.png")
    check(await B.evaluate(topmost("#finBar button[data-sb=\"rev\"]")) and await B.evaluate(topmost("#finBar b")), "desktop: Signed bar text and Start revision visible (not behind the search bar or side panel)")
    await B.evaluate("document.querySelector('.ff').click()"); await B.wait_for_timeout(200)
    check(await B.evaluate(topmost("#finMsg")), "desktop: the 'locked' message is visible (not under the search bar)")
    await B.evaluate("document.querySelector('[data-sb=\"list\"]').click()"); await B.wait_for_selector("#repDlg:not([hidden])")
    fnB, txtB, _ = await pdf_text(B, lambda: B.evaluate("document.querySelectorAll('[data-rdl]')[1].click()"), "signed1_deviceB.pdf")
    check(re.search(r"Report \d{4}-0007", txtB) and "Revision 2" not in txtB, "other device can download version 1 from the account")
    await B.click("#repX")
    # numbering: can't go back onto a used number; next is 0008
    r = await B.evaluate("fetch('/api/report-number?year='+new Date().getFullYear(),{headers:{authorization:'Bearer test:signer'}}).then(r=>r.json())"); print("  counter:", r)
    check(r["next"] == 8 and r["used"] == 7, "next number is 0008 after signing 0007")
    await B.evaluate("document.querySelector('#fileMenu [data-act=\"settings\"]').click()"); await B.wait_for_selector("#rnIn"); await B.fill("#rnIn", "5"); await B.click("#rnSave"); await B.wait_for_timeout(300)
    msg = await B.inner_text("#rnMsg"); print("  ", msg); check("already been used" in msg, "setting the number back onto a used one is refused")
    await B.screenshot(path=SH+"settings_sig_desktop.png")
    print("errors:", ea, eb)
    if ea or eb: fails.append("page errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
