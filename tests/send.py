# Send report: phone share sheet with the PDF (share is simulated — test Chrome has none), computer download + email draft / Gmail,
# "Send a link" (opens the signed PDF without signing in; can be turned off), and the job's Sent list.
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>; python3 tests/make_sig_imgs.py
import asyncio, re
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; SH = "/home/claude/shots/"
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
SPY = """window.__mailto=[];const oc=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(String(this.href).startsWith('mailto:')){window.__mailto.push(this.href);return;}return oc.call(this)};
if(window.__fakeShare){navigator.canShare=()=>true;navigator.share=async d=>{const f=d.files[0];window.__shared={n:d.files.length,name:f.name,size:f.size,type:f.type,title:d.title,text:d.text,head:new TextDecoder().decode(new Uint8Array(await f.slice(0,5).arrayBuffer()))};};}"""
async def device(b, user, mob):
  ctx = await b.new_context(viewport={"width":390 if mob else 1400,"height":844 if mob else 900}, is_mobile=mob, has_touch=mob, accept_downloads=True)
  await ctx.route("https://mail.google.com/**", lambda r: r.fulfill(body="gmail compose", content_type="text/html"))
  await ctx.add_init_script(("window.__fakeShare=true;" if mob else "") + SPY)
  pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache'); localStorage.setItem('osm1-testuser','{user}'); localStorage.setItem('osm1-nohome','1')")
  await pg.reload(); await pg.wait_for_timeout(900); return ctx, pg, errs
async def signed_job(pg, mob):
  bar = "#topBar" if mob else "#modeBar"; tap = pg.tap if mob else pg.click
  await tap(f'{bar} [data-mode="evaluate"]'); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(150)
  await tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await tap("#logClose"); await pg.wait_for_timeout(200)
  await pg.evaluate("""(()=>{const H=__osm.items.find(i=>i.type==='pin');const row=(hz,t,b)=>({hz,top:t,bot:b,matrix:'10YR 4/3',conc:'',depl:'',tex:'sil',clay:'20',frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
    H.field.hz=[row('Ap','0','9'),row('Bt','9','30')]; Object.assign(__osm.meta,{name:'Send Test',address:'2 Example Ln',address2:'Sampletown, OH 44000',client:'Example Applicant',county:'Wayne',township:'Test',parcel:'11-111'}); __osm.commit(__osm.snap());})()""")
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"settings\"]').click()"); await pg.wait_for_selector("#profDlg:not([hidden])"); await pg.wait_for_timeout(300)
  await pg.fill('#profBody [data-p="name"]', "Test Evaluator"); await pg.fill('#profBody [data-p="cert"]', "SE-0000"); await pg.fill('#profBody [data-p="phone"]', "330-555-0100")
  for k, f in [("sig", "/tmp/testimg/signature.jpg"), ("stamp", "/tmp/testimg/stamp.jpg")]:
    async with pg.expect_file_chooser() as fc: await pg.evaluate(f"document.querySelector('[data-img=\"{k}\"]').click()")
    await (await fc.value).set_files(f); await pg.wait_for_timeout(1300)
  await tap("#profClose"); await tap(f'{bar} [data-mode="finalize"]'); await pg.wait_for_timeout(300)
  await tap("#signFab"); await pg.wait_for_selector("#signDlg:not([hidden])"); await pg.wait_for_timeout(400)
  pg.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
  await tap("#signGo"); await pg.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000)
  return tap
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    # ---------- phone: share sheet ----------
    ctx, A, ea = await device(b, "sender", True); tap = await signed_job(A, True)
    check(await A.evaluate("!!document.getElementById('signSend')"), "signed screen offers Send report")
    await tap("#signSend"); await A.wait_for_selector("#sendDlg:not([hidden])"); await A.wait_for_timeout(500)
    info = await A.evaluate("({sub:document.getElementById('sdSub').value,msg:document.getElementById('sdMsg').value,btns:[...document.querySelectorAll('#sdGo button')].map(b=>b.textContent)})")
    print("  phone:", info["sub"], "|", info["btns"])
    check("Soil evaluation report" in info["sub"] and "2 Example Ln" in info["sub"] and "Test Evaluator" in info["msg"], "subject and message filled in (number, address, evaluator)")
    check(info["btns"][0] == "Share PDF", "phone: Share PDF button")
    await A.fill("#sdTo", "designer@example.com")
    await A.screenshot(path=SH+"send_phone.png")
    check(await A.evaluate(topmost('[data-send="share"]')), "phone: Share PDF button visible")
    await tap('[data-send="share"]'); await A.wait_for_timeout(500)
    sh = await A.evaluate("window.__shared"); print("  shared:", {k: sh[k] for k in ("n", "name", "type", "head", "title")})
    check(sh and sh["n"] == 1 and sh["head"] == "%PDF-" and sh["name"].startswith("Report_") and sh["type"] == "application/pdf", "share sheet gets the signed PDF attached")
    sent = await A.evaluate("__osm.meta.sent"); check(len(sent) == 1 and sent[0]["to"] == "designer@example.com" and sent[0]["via"] == "share", "job notes who it went to")
    check("designer@example.com" in await A.inner_text("#sdSent"), "Sent list shows it")
    await A.screenshot(path=SH+"send_phone_sent.png")
    # link from the phone: email app with the link in it
    await A.evaluate("document.querySelector('input[name=sdHow][value=link]').click()"); await A.wait_for_function("document.getElementById('sdMsg').value.includes('/r/')", timeout=15000)
    msg = await A.input_value("#sdMsg"); url = re.search(r"http://\S+/r/[A-Za-z0-9]+", msg).group(0); print("  link:", url)
    check(await A.evaluate("document.querySelector('#sdGo button').textContent") == "Open email", "link: Open email button")
    await tap('[data-send="email"]'); await A.wait_for_timeout(300)
    mt = await A.evaluate("window.__mailto.slice(-1)[0]") or ""; print("  mailto:", mt[:110], "…")
    check(mt.startswith("mailto:designer%40example.com?subject=") and "%2Fr%2F" in mt, "email draft has the address, subject and link")
    r = await A.request.get(url); body = await r.body()
    check(r.status == 200 and body[:5] == b"%PDF-" and "pdf" in r.headers.get("content-type", ""), "the link opens the signed PDF without signing in")
    await tap("#sendX"); await A.wait_for_timeout(200)
    check("sent to designer@example.com" in await A.inner_text("#finBar"), "Review bar says who it was sent to")
    check(await A.evaluate(topmost('#finBar [data-sb="send"]')), "Send report button visible on the Review bar")
    await A.screenshot(path=SH+"review_sent_phone.png")
    # turn the link off
    await A.evaluate("document.querySelector('[data-sb=\"send\"]').click()"); await A.wait_for_selector("#sendDlg:not([hidden])"); await A.wait_for_timeout(300)
    A.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await A.evaluate("document.querySelector('[data-lnoff]').click()"); await A.wait_for_timeout(500)
    r2 = await A.request.get(url); t2 = await r2.text()
    check(r2.status == 410 and "turned off" in t2, "a turned-off link says so instead of opening the PDF")
    r3 = await A.request.get(U + "r/NOTAREALTOKEN12345"); check(r3.status == 404, "a made-up link finds nothing")
    await ctx.close()
    # ---------- computer: download + email app / Gmail ----------
    ctx, B, eb = await device(b, "sender2", False); click = await signed_job(B, False)
    await click("#signX"); await B.wait_for_timeout(200)
    await B.click('#finBar [data-sb="send"]'); await B.wait_for_selector("#sendDlg:not([hidden])"); await B.wait_for_timeout(500)
    btns = await B.evaluate("[...document.querySelectorAll('#sdGo button')].map(b=>b.textContent)"); print("  computer:", btns)
    check(btns == ["Download PDF + open email", "Download PDF + open Gmail"], "computer: download + email / Gmail buttons")
    await B.click('[data-send="email"]'); await B.wait_for_timeout(200)
    check("Type the email address" in await B.inner_text("#sdOut"), "asks for the address first")
    await B.fill("#sdTo", "designer@example.com")
    async with B.expect_download() as d: await B.click('[data-send="email"]')
    dl = await d.value; print("  downloaded:", dl.suggested_filename)
    mt = await B.evaluate("window.__mailto.slice(-1)[0]") or ""
    check(dl.suggested_filename.startswith("Report_") and mt.startswith("mailto:designer%40example.com"), "PDF downloads and the email draft opens")
    print("  ", await B.inner_text("#sdOut"))
    async with B.expect_popup() as pp:
      async with B.expect_download() as d2: await B.click('[data-send="gmail"]')
    pop = await pp.value; await pop.wait_for_url("https://mail.google.com/**", timeout=10000); print("  gmail:", pop.url[:120], "…")   # opens blank first, then goes to Gmail
    check(pop.url.startswith("https://mail.google.com/mail/?view=cm") and "to=designer%40example.com" in pop.url and "su=Soil" in pop.url, "Gmail draft opens with address and subject")
    await B.screenshot(path=SH+"send_desktop.png")
    check(await B.evaluate(topmost('[data-send="gmail"]')) and await B.evaluate(topmost('#sdTo')), "computer: Send screen buttons and To box visible")
    check(await B.evaluate("__osm.meta.sent.length") == 2, "both sends noted")
    # a link needs the report on the account: made right after signing (backup happens first)
    await B.evaluate("document.querySelector('input[name=sdHow][value=link]').click()"); await B.wait_for_function("document.getElementById('sdMsg').value.includes('/r/')", timeout=15000)
    check(True, "computer: link made (signed report backed up first)")
    print("errors:", ea, eb)
    if ea or eb: fails.append("page errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
