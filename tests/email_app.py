# Email straight from the app (user, 2026-12-04): Email on a signed report opens an email screen with To (the applicant's email), Subject and
# Message filled in from Settings → Preferences → Email, the signed PDF attached; all of it can be changed; Send goes through the app's
# server (/api/email → the email service). Not set up / signed out → it says so and offers Share instead.
# needs: python3 tests/fakemail.py (port 8799) and MAIL_API=http://127.0.0.1:8799/emails node tests/devserver.mjs 8787 <fresh db>
import asyncio, json, base64
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      open("/tmp/fakemail.json", "w").write("")
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-testuser','mailer{tag[0]}'); localStorage.setItem('osm1-evaluator', JSON.stringify({{name:'Test Evaluator',company:'Test Soil Co.'}})); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(1000)
      # preferences: their own subject and message
      await pg.evaluate("openSettings('email')"); await pg.wait_for_timeout(300)
      check(await pg.evaluate(f"({VIS})(document.getElementById('setMailBody'))") and "Email" in await pg.evaluate("[...document.querySelectorAll('#profTabs [aria-selected=true]')].map(b=>b.textContent).join()"), f"{tag}: Settings → Preferences → Email shows the subject and message")
      await pg.fill("#setMailSubj", "Soil report – [Street], [City]"); await pg.fill("#setMailBody", "Hi [Client],\n\nHere is the report for [Address] ([County]).\n\n[My name]\n[Company]")
      await pg.fill("#setMailReply", "me@evaluator.test")
      await pg.evaluate("document.getElementById('profClose').click()")
      await pg.evaluate("""(async()=>{localStorage.setItem('osm1-contacts', JSON.stringify([{id:'cP',name:'Pat Example',email:'pat@example.com'}]));
        startBlankJob();Object.assign(__osm.meta,{name:'Mail Job',client:'Pat Example',clientId:'cP',address:'386 Crawford St',address2:'Fredericksburg, OH 44627',county:'Wayne'});__osm.meta.report={state:'signed',rev:1,at:Date.now(),versions:[{rev:1,at:Date.now()}]};__osm.commit(__osm.snap());await __osm.jobsSave();window.__sid=__osm.meta.jobId;})()""")
      await pg.evaluate("""(b64)=>new Promise(res=>{const r=indexedDB.open('osm-cache',1);r.onupgradeneeded=()=>r.result.createObjectStore('t');r.onsuccess=()=>{const t=r.result.transaction('t','readwrite');t.objectStore('t').put({at:Date.now(),d:{pdf:Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),rev:1,at:Date.now(),file:'x.pdf'}},'rpt:'+window.__sid+':1');t.oncomplete=()=>res(1);};})""", base64.b64encode(PDF).decode())
      await pg.evaluate("[...document.querySelectorAll('.bigback,#topJobs')].find(b=>b.offsetParent).click()"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(400)
      await pg.tap("[data-jrep]"); await pg.wait_for_selector("#jrDlg:not([hidden])"); await pg.wait_for_timeout(800)
      await pg.tap('#jrDlg [data-jr="mail"]'); await pg.wait_for_selector("#mailDlg:not([hidden])"); await pg.wait_for_timeout(300)
      to, sub, msg = await pg.input_value("#mlTo"), await pg.input_value("#mlSub"), await pg.input_value("#mlMsg"); print("  ", to, "|", sub, "|", msg.replace("\n", " / "))
      check(to == "pat@example.com" and sub == "Soil report – 386 Crawford St, Fredericksburg" and msg.startswith("Hi Pat Example,") and "386 Crawford St, Fredericksburg, OH 44627 (Wayne County)" in msg and msg.endswith("Test Evaluator\nTest Soil Co."), f"{tag}: To, Subject and Message filled in from their Email preferences")
      check("_soil_report_signed.pdf" in await pg.inner_text("#mlFile"), f"{tag}: the signed PDF shows as attached")
      for sel in ["#mlTo", "#mlSub", "#mlMsg", "#mlSend", "#mlX"]: check(await pg.evaluate(f"({VIS})(document.querySelector('{sel}'))"), f"{tag}: {sel} visible on top")
      check(await pg.evaluate("document.activeElement.tagName") not in ("INPUT", "TEXTAREA"), f"{tag}: no keyboard popping up by itself")
      await pg.screenshot(path=f"/home/claude/shots/mail_{tag}.png")
      await pg.fill("#mlMsg", msg + "\n\nP.S. The septic designer has a copy too.")
      await pg.tap("#mlSend"); await pg.wait_for_function("document.getElementById('mlSend').textContent.startsWith('Sent')", timeout=10000)
      sent = json.loads(open("/tmp/fakemail.json").read() or "{}")
      print("  sent:", {k: sent.get(k) for k in ("from", "to", "subject", "reply_to")}, "| attachment:", sent.get("attachments", [{}])[0].get("filename"))
      check(sent.get("to") == ["pat@example.com"] and sent.get("subject") == sub and sent.get("text", "").endswith("P.S. The septic designer has a copy too.") and sent.get("reply_to") == "me@evaluator.test" and sent.get("from", "").startswith("Test Soil Co. <"), f"{tag}: Send emails it with their edits, from their company name, replies to them")
      att = sent.get("attachments", [{}])[0]
      check(att.get("filename", "").endswith("_soil_report_signed.pdf") and base64.b64decode(att.get("content", "")) == PDF, f"{tag}: with the signed PDF attached")
      await pg.wait_for_timeout(1600); check(await pg.evaluate("document.getElementById('mailDlg').hidden"), f"{tag}: the email screen closes after sending")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    # signed out: says so and offers Share instead
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page()
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(800)
    await pg.evaluate("openMailer({address:'1 Test Rd',client:'X'}, new Uint8Array([37,80,68,70]), 'x.pdf', ()=>{})"); await pg.wait_for_timeout(200)
    await pg.fill("#mlTo", "x@example.com"); await pg.tap("#mlSend"); await pg.wait_for_timeout(400)
    check("sign in" in (await pg.inner_text("#mlOut")).lower() and await pg.evaluate(f"({VIS})(document.getElementById('mlShare'))"), "signed out: it says to sign in and offers Share instead")
    await ctx.close(); await b.close()
  print("FAILS:", fails)
asyncio.run(main())
