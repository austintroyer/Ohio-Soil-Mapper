# A completed job's report from All Jobs (user, 2026-12-04): a report button with a green check sits beside the ⋯ on signed jobs only;
# it opens the signed report (drawn by PDF.js, so it shows on Android too), with Download PDF and Email (share sheet with the PDF attached on phones/tablets; download + email draft
# on a computer). Tablet, tablet upright, phone; grid and list.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
PDF = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True, accept_downloads=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("""(async()=>{startBlankJob();Object.assign(__osm.meta,{name:'Open Job'});__osm.commit(__osm.snap());await __osm.jobsSave();
        startBlankJob();Object.assign(__osm.meta,{name:'Signed Job',client:'Pat Example',address:'386 Crawford St',address2:'Fredericksburg, OH 44627'});__osm.meta.report={state:'signed',rev:1,at:Date.now(),versions:[{rev:1,at:Date.now()}]};__osm.commit(__osm.snap());await __osm.jobsSave();
        window.__sid=__osm.meta.jobId;})()""")
      await pg.evaluate("""(pdf)=>new Promise(res=>{const r=indexedDB.open('osm-cache',1);r.onupgradeneeded=()=>r.result.createObjectStore('t');r.onsuccess=()=>{const t=r.result.transaction('t','readwrite');t.objectStore('t').put({at:Date.now(),d:{pdf:new TextEncoder().encode(pdf),rev:1,at:Date.now(),file:'x.pdf'}},'rpt:'+window.__sid+':1');t.oncomplete=()=>res(1);};})""", PDF)
      await pg.evaluate("[...document.querySelectorAll('.bigback,#topJobs')].find(b=>b.offsetParent).click()"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(400)
      for view in (["grid", "table"] if W >= 820 else ["list"]):
        if view != "list": await pg.evaluate(f"document.querySelector('#jobsView [data-v={view}]').click()"); await pg.wait_for_timeout(250)
        reps = await pg.evaluate("[...document.querySelectorAll('[data-jrep]')].map(b=>b.closest('[data-jo]').textContent.includes('Signed Job'))")
        check(reps == [True], f"{tag} {view}: only the completed job has the report button ({reps})")
        pos = await pg.evaluate("(()=>{const r=document.querySelector('[data-jrep]').getBoundingClientRect(),m=document.querySelector('[data-jrep]').parentElement.querySelector('[data-jm]').getBoundingClientRect();return [Math.round(m.left-r.right),Math.round(Math.abs(m.top-r.top))]})()")
        check(await pg.evaluate(f"({VIS})(document.querySelector('[data-jrep]'))") and 0 <= pos[0] <= 12 and pos[1] <= 4, f"{tag} {view}: the report button is visible, right beside the ⋯ ({pos})")
        green = await pg.evaluate("[...document.querySelectorAll('[data-jrep] circle')].some(c=>c.getAttribute('fill')==='#1d8a3e')"); check(green, f"{tag} {view}: with a green check")
      await pg.screenshot(path=f"/home/claude/shots/jobreport_list_{tag.replace(' ', '_')}.png")
      menus = await pg.evaluate("(()=>{const out={};for(const c of document.querySelectorAll('[data-jo]')){c.querySelector('[data-jm]').click();out[c.textContent.includes('Signed Job')?'signed':'open']=[...document.querySelectorAll('#jobMenu button')].map(b=>b.textContent);jmClose();}return out})()")
      check(menus["signed"][0] == "View report" and "View report" not in menus["open"], f"{tag}: the ⋯ menu has View report on the completed job only ({menus})")
      await pg.evaluate("(()=>{const c=[...document.querySelectorAll('[data-jo]')].find(c=>c.textContent.includes('Signed Job'));c.querySelector('[data-jm]').click();})()"); await pg.wait_for_timeout(200)
      await pg.tap('#jobMenu [data-a="report"]'); await pg.wait_for_selector("#jrDlg:not([hidden])"); await pg.wait_for_timeout(500)
      check("Signed Job" in await pg.inner_text("#jrT"), f"{tag}: View report opens the same report")
      await pg.evaluate("jrClose()"); await pg.wait_for_timeout(200)
      await pg.tap("[data-jrep]"); await pg.wait_for_selector("#jrDlg:not([hidden])"); await pg.wait_for_timeout(700)
      check(await pg.evaluate("document.getElementById('jobsPage').hidden") is False and "Signed Job" in await pg.inner_text("#jrT") and "Signed" in await pg.inner_text("#jrS"), f"{tag}: tapping it opens the report over All Jobs (the job doesn't open)")
      await pg.wait_for_selector("#jrView .jrpages canvas", timeout=15000)
      pages = await pg.evaluate("(()=>{const c=document.querySelector('#jrView .jrpages canvas'),v=document.getElementById('jrView').getBoundingClientRect(),r=c.getBoundingClientRect();return [document.querySelectorAll('#jrView canvas').length,Math.round(r.width),Math.round(v.width)]})()")
      check(pages[0] == 1 and pages[1] > pages[2]*0.8 and not await pg.evaluate("!!document.querySelector('#jrView .jrno')"), f"{tag}: the app draws the report's pages itself — no 'this browser can't show it' ({pages})")
      for sel in ['[data-jr="dl"]', '[data-jr="mail"]', '[data-jr="x"]']: check(await pg.evaluate(f"({VIS})(document.querySelector('#jrDlg {sel}'))"), f"{tag}: {sel} visible")
      await pg.screenshot(path=f"/home/claude/shots/jobreport_{tag.replace(' ', '_')}.png")
      async with pg.expect_download() as d: await pg.tap('#jrDlg [data-jr="dl"]')
      dl = await d.value; check(dl.suggested_filename == "Pat_Example_386_Crawford_St_soil_report_signed.pdf", f"{tag}: Download gives the signed PDF ({dl.suggested_filename})")
      await pg.evaluate("(()=>{document.addEventListener('click',()=>{window.__inTap=true;setTimeout(()=>window.__inTap=false,0);},true);navigator.canShare = () => true; navigator.share = d => { if(!window.__inTap) return Promise.reject(new DOMException('needs a tap','NotAllowedError')); window.__shared = d.files[0].name + '|' + d.files[0].type + '|' + d.title + '|' + d.text; return Promise.resolve(); };})()")
      await pg.tap('#jrDlg [data-jr="mail"]'); await pg.wait_for_selector("#mailDlg:not([hidden])"); await pg.wait_for_timeout(200)
      check(await pg.input_value("#mlSub") == "386 Crawford St Soil Report" and "Hello Pat Example," in await pg.input_value("#mlMsg"), f"{tag}: Email opens the email screen, filled in")
      await pg.fill("#mlTo", "pat@example.com"); await pg.tap("#mlSend"); await pg.wait_for_timeout(500)   # signed out here: it says so, Share instead appears
      await pg.tap("#mlShare"); await pg.wait_for_timeout(300); sh = await pg.evaluate("window.__shared") or ""; print("  ", sh.replace("\n", " / "))
      check(sh.startswith("Pat_Example_386_Crawford_St_soil_report_signed.pdf|application/pdf|386 Crawford St Soil Report|Hello Pat Example,"), f"{tag}: Share instead opens the share sheet with the PDF attached")
      await pg.tap("#mlX"); await pg.wait_for_timeout(200)
      await pg.tap('#jrDlg [data-jr="x"]'); await pg.wait_for_timeout(200); check(await pg.evaluate("document.getElementById('jrDlg').hidden"), f"{tag}: Close")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
