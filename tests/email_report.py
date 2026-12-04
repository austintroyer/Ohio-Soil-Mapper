# Email report (user, 2026-12-04): after signing, Review has Email report. Subject "<street> Soil Report"; the message comes from Settings →
# Preferences → Email settings; Open my email app fills a draft (mailto); Send from the app emails a saved client through the server (fake service here).
# needs: MAIL_API=http://localhost:8799/emails node tests/devserver.mjs 8787 <fresh db>; test pictures in /tmp/testimg (tests/make_sig_imgs.py)
import asyncio, json, threading, base64, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; SH = "/tmp/shots/"; got = []
class Mail(BaseHTTPRequestHandler):
  def do_POST(self):
    n = int(self.headers.get("content-length", 0)); got.append({"auth": self.headers.get("authorization"), **json.loads(self.rfile.read(n))})
    self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(b'{"id":"x"}')
  def log_message(self, *a): pass
threading.Thread(target=HTTPServer(("127.0.0.1", 8799), Mail).serve_forever, daemon=True).start()
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.bottom<=innerHeight&&!!t&&(t===e||e.contains(t))}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":820,"height":1180}, is_mobile=True, has_touch=True, accept_downloads=True); A = await ctx.new_page(); errs = []
    A.on("pageerror", lambda e: errs.append(str(e)))
    await A.goto(U); await A.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache'); localStorage.setItem('osm1-testuser','mailer'); localStorage.setItem('osm1-county','Wayne')")
    await A.reload(); await A.wait_for_timeout(1200)
    if await A.is_visible("#jobsPage"):
      await A.click("#jobsNew"); await A.fill("#jnIn", "Crawford"); await A.click("#jnGo"); await A.wait_for_timeout(700)
    tap = A.tap
    async def mode(m):
      await A.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()"); await A.wait_for_timeout(300)
    await mode("evaluate"); await A.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await A.wait_for_timeout(150)
    await tap("#evHole"); await A.wait_for_selector("#hnDlg:not([hidden])"); await tap("#hnAdd"); await A.wait_for_selector("#logDlg:not([hidden])"); await tap("#logClose"); await A.wait_for_timeout(200)
    await A.evaluate("""(()=>{const H=__osm.items.filter(i=>i.type==='pin');const row=(hz,t,b,m,tex,cl)=>({hz,top:t,bot:b,matrix:m,conc:'',depl:'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
      H[0].field.hz=[row('Ap','0','9','10YR 4/3','sil','20'),row('Bt1','9','22','10YR 5/4','sicl','32')]; H[0].field.lim={pswt:{v:'22',note:'',set:true}};
      Object.assign(__osm.meta,{name:'Crawford',address:'386 CRAWFORD ST',address2:'Wooster, OH 44691',client:'Sam Owner',county:'Wayne',township:'Test',parcel:'00-000'});
      __osm.commit(__osm.snap());
      localStorage.setItem('osm1-contacts', JSON.stringify([{id:'c1',name:'Pat Designer',email:'pat@example.com'},{id:'c2',name:'Lee Builder',company:'Lee Homes',email:'lee@example.com'}]));})()""")
    await A.wait_for_timeout(500)
    # Settings → Preferences → Email settings
    await A.evaluate("openSettings('email')"); await A.wait_for_selector("#profDlg:not([hidden])"); await A.wait_for_timeout(300)
    check(await A.evaluate(topmost("#setEmailTpl")) and "Hello [Client]" in await A.input_value("#setEmailTpl"), "Preferences has Email settings with the standard message")
    await A.screenshot(path=SH+"email_prefs_tablet.png")
    await A.fill("#setEmailTpl", "Hi [Client],\n\nYour soil report for [Address] is attached.\n\nThanks,\n[My name]\n[Company]"); await A.wait_for_timeout(200)
    await A.evaluate("openSettings('profile')"); await A.wait_for_timeout(300)
    await A.fill('#profBody [data-p="name"]', "Test Evaluator"); await A.fill('#profBody [data-p="cert"]', "SE-0000"); await A.evaluate("openSettings('sig')"); await A.wait_for_timeout(300)
    for k, f in [("sig", "/tmp/testimg/signature.jpg"), ("stamp", "/tmp/testimg/stamp.jpg")]:
      async with A.expect_file_chooser() as fc: await A.evaluate(f"document.querySelector('[data-img=\"{k}\"]').click()")
      await (await fc.value).set_files(f); await A.wait_for_timeout(1500)
    await tap("#profClose"); await A.wait_for_timeout(300)
    await mode("finalize"); await A.wait_for_timeout(400)
    await tap("#signFab"); await A.wait_for_selector("#signDlg:not([hidden])"); await A.wait_for_timeout(400)
    A.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await tap("#signGo"); await A.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000)
    check("Email report" in await A.inner_text("#signBody"), "after signing: Email report button")
    await tap("#signX"); await A.wait_for_timeout(300)
    check(await A.evaluate(topmost('#finBar [data-sb="send"]')) and (await A.inner_text('#finBar [data-sb="send"]')).strip() == "Email report", "Review's signed bar has a visible Email report button")
    await tap('#finBar [data-sb="send"]'); await A.wait_for_selector("#sendDlg:not([hidden])"); await A.wait_for_timeout(800)
    subj, body = await A.input_value("#sdSub"), await A.input_value("#sdMsg")
    print("  subject:", subj); print("  message:", body.replace("\n", " / "))
    check(subj == "386 Crawford St Soil Report", "subject is the street address + Soil Report")
    check(body.startswith("Hi Sam Owner,") and "386 Crawford St, Wooster, OH 44691" in body and body.endswith("Test Evaluator"), "message is the saved one, filled in, empty Company line dropped")
    opts = await A.evaluate("[...document.querySelectorAll('#sdCt option')].map(o=>o.textContent)")
    check(len(opts) == 3 and "Pat Designer — pat@example.com" in opts, f"saved clients listed ({opts})")
    check(await A.evaluate("document.querySelector('[data-send=\"app\"]').disabled"), "Send from the app is off until a saved client is picked")
    for s in ["#sdCt", "#sdTo", '[data-send="app"]', '[data-send="email"]']: check(await A.evaluate(topmost(s)), f"{s} visible on the tablet")
    await A.screenshot(path=SH+"email_dialog_tablet.png")
    # open my email app (mailto) with a typed address
    await A.evaluate("(()=>{window.__mailto=[]; const c=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){ if(String(this.href||'').startsWith('mailto:')) __mailto.push(this.href); else c.call(this); }; return 1})()")
    await A.fill("#sdTo", "someone@example.org"); await A.wait_for_timeout(150)
    async with A.expect_download() as d: await tap('[data-send="email"]')
    dl = await d.value; mt = await A.evaluate("__mailto")
    q = urllib.parse.parse_qs(urllib.parse.urlparse(mt[0]).query) if mt else {}
    check(mt and mt[0].startswith("mailto:someone%40example.org") and q.get("subject") == ["386 Crawford St Soil Report"] and q.get("body", [""])[0].startswith("Hi Sam Owner,"), "Open my email app: draft with the address, subject and message")
    check(dl.suggested_filename.endswith(".pdf"), f"…and the PDF downloads to attach ({dl.suggested_filename})")
    # send from the app to a saved client
    await A.select_option("#sdCt", "pat@example.com"); await A.wait_for_timeout(200)
    check(await A.input_value("#sdTo") == "pat@example.com" and (await A.input_value("#sdMsg")).startswith("Hi Pat Designer,"), "picking a client fills the address and greets them")
    check(not await A.evaluate("document.querySelector('[data-send=\"app\"]').disabled"), "Send from the app is on for a saved client")
    await tap('[data-send="app"]'); await A.wait_for_function("document.getElementById('sdOut').textContent.startsWith('Sent') || document.getElementById('sdOut').classList.contains('bad')", timeout=20000)
    out = await A.inner_text("#sdOut"); print("  ", out)
    m = got[-1] if got else {}
    att = (m.get("attachments") or [{}])[0]
    check(out == "Sent to pat@example.com." and m.get("to") == ["pat@example.com"] and m.get("subject") == "386 Crawford St Soil Report", "sent from the app to the client with the subject")
    check(att.get("filename", "").endswith(".pdf") and base64.b64decode(att.get("content", ""))[:5] == b"%PDF-", "the signed PDF is attached")
    check(m.get("text", "").startswith("Hi Pat Designer,"), "message body sent")
    print("  from:", m.get("from"), "| reply to:", m.get("reply_to"))
    check("sent from the app" in await A.inner_text("#sdSent"), "the Sent list shows it")
    await A.screenshot(path=SH+"email_sent_tablet.png")
    # not a saved client: the server refuses too
    r = await A.evaluate("fetch(`/api/jobs/${__osm.meta.jobId}/reports/${__osm.meta.report.rev}/email`, {method:'POST', headers:{authorization:'Bearer test:mailer','content-type':'application/json'}, body: JSON.stringify({to:'stranger@example.org', subject:'x', body:'y'})}).then(r=>r.json()).then(j=>j.error||'sent')")
    check("saved clients" in r, f"server only sends to saved clients ({r})")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
