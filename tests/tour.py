# Screenshot tour of every screen (phone + computer) for design review: python3 tests/tour.py [outdir]
# needs: TEST_AUTH=yes-local-tests-only node tests/devserver.mjs 8787 <fresh db>; python3 tests/make_sig_imgs.py
import asyncio, sys, os
from playwright.async_api import async_playwright
U = "http://localhost:8787/"; OUT = (sys.argv[1] if len(sys.argv) > 1 else "/home/claude/tour") + "/"; os.makedirs(OUT, exist_ok=True)
async def shot(pg, name): await pg.wait_for_timeout(350); await pg.screenshot(path=OUT + name + ".png")
async def tour(b, tag, mob):
  ctx = await b.new_context(viewport={"width": 390 if mob else 1400, "height": 844 if mob else 900}, is_mobile=mob, has_touch=mob, accept_downloads=True)
  await ctx.add_init_script("window.__mailto=[];const oc=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(String(this.href).startsWith('mailto:'))return;return oc.call(this)};")
  pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(U); await pg.evaluate(f"localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); indexedDB.deleteDatabase('osm-cache'); localStorage.setItem('osm1-testuser','tour{tag}')"); await pg.reload(); await pg.wait_for_timeout(900)
  tap = pg.tap if mob else pg.click; bar = "#topBar" if mob else "#modeBar"
  await shot(pg, f"{tag}_01_jobs_empty")
  await tap("#jobsQuick"); await shot(pg, f"{tag}_02_quickjob"); await tap("#qjX")
  await tap("#jobsNew"); await shot(pg, f"{tag}_03_newjob"); await pg.fill("#jnIn", "Example Farm"); await tap("#jnGo"); await pg.wait_for_timeout(500)
  await shot(pg, f"{tag}_04_findparcel"); await tap("#ppSkip"); await pg.wait_for_timeout(300)
  await pg.evaluate("""(()=>{Object.assign(__osm.meta,{client:'Sam Example',appPhone:'330-555-0101',address:'9 Example Pike',address2:'Sampleton, OH 44000',parcel:'12-345',county:'Wayne',township:'Test'});})()""")
  await tap("#jobDone"); await pg.wait_for_timeout(300); await tap(f'{bar} [data-mode="job"]'); await shot(pg, f"{tag}_05_jobinfo")
  await tap("#jobDone"); await pg.wait_for_timeout(300)
  await tap(f'{bar} [data-mode="evaluate"]'); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await shot(pg, f"{tag}_06_evaluate")
  await tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await shot(pg, f"{tag}_07_holename"); await tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(500)
  await shot(pg, f"{tag}_08_soillog"); await tap("#logClose"); await pg.wait_for_timeout(300)
  await pg.evaluate("""(()=>{const H=__osm.items.find(i=>i.type==='pin');const row=(hz,t,b,m,tex,cl)=>({hz,top:t,bot:b,matrix:m,conc:'',depl:'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
    H.field.hz=[row('Ap','0','9','10YR 4/3','sil','20'),row('Bt','9','30','10YR 5/4','sicl','32')];H.field.lim={pswt:{v:'22',note:'depletions',set:true}};__osm.commit(__osm.snap());})()""")
  await pg.evaluate("document.getElementById('topMenu').click()" if mob else "document.getElementById('fileBtn').click()"); await shot(pg, f"{tag}_09_menu"); await pg.keyboard.press("Escape"); await pg.mouse.click(5, 400) if not mob else None
  await pg.evaluate("document.getElementById('fileMenu').hidden=true")
  await tap(f'{bar} [data-mode="finalize"]'); await pg.wait_for_timeout(500); await shot(pg, f"{tag}_10_review")
  await tap("#signFab"); await pg.wait_for_selector("#signDlg:not([hidden])"); await shot(pg, f"{tag}_11_signcheck")
  await pg.evaluate("[...document.querySelectorAll('[data-go=\"settings\"]')][0].click()"); await pg.wait_for_selector("#profDlg:not([hidden])")
  await pg.fill('#profBody [data-p="name"]', "Test Evaluator"); await pg.fill('#profBody [data-p="cert"]', "SE-0000"); await pg.fill('#profBody [data-p="company"]', "Example Soils LLC"); await pg.fill('#profBody [data-p="phone"]', "330-555-0100")
  for k, f in [("sig", "/tmp/testimg/signature.jpg"), ("stamp", "/tmp/testimg/stamp.jpg")]:
    async with pg.expect_file_chooser() as fc: await pg.evaluate(f"document.querySelector('[data-img=\"{k}\"]').click()")
    await (await fc.value).set_files(f); await pg.wait_for_timeout(1200)
  await pg.evaluate("document.getElementById('profBody').scrollTop=0"); await shot(pg, f"{tag}_12_settings")
  await pg.evaluate("document.querySelector('.imgslots').scrollIntoView()"); await shot(pg, f"{tag}_13_settings_sig")
  await tap("#profClose"); await tap(f'{bar} [data-mode="finalize"]'); await pg.wait_for_timeout(300)
  await tap("#signFab"); await pg.wait_for_selector("#signDlg:not([hidden])"); await shot(pg, f"{tag}_14_signready")
  pg.once("dialog", lambda d: asyncio.ensure_future(d.accept())); await tap("#signGo"); await pg.wait_for_function("document.getElementById('signT').textContent==='Signed'", timeout=15000); await shot(pg, f"{tag}_15_signed")
  await tap("#signX"); await shot(pg, f"{tag}_16_review_signed")
  await pg.evaluate("document.querySelector('[data-sb=\"send\"]').click()"); await pg.wait_for_selector("#sendDlg:not([hidden])"); await shot(pg, f"{tag}_17_send"); await tap("#sendX")
  await pg.evaluate("document.querySelector('[data-sb=\"list\"]').click()"); await shot(pg, f"{tag}_18_signedreports"); await tap("#repX")
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"docs\"]').click()"); await shot(pg, f"{tag}_19_documents"); await tap("#docX")
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"contacts\"]').click()"); await tap("#ctNew"); await pg.fill("#ce_name", "Pat Example"); await pg.fill("#ce_company", "Example Design"); await pg.fill("#ce_email", "pat@example.com"); await pg.fill("#ce_phone", "330-555-0177")
  await shot(pg, f"{tag}_20_contact_edit"); await tap("#ceGo"); await shot(pg, f"{tag}_21_contacts"); await tap("#ctX")
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"export\"]').click()"); await shot(pg, f"{tag}_22_export"); await tap('[data-exp="x"]')
  await tap(f'{bar} [data-mode="map"]'); await shot(pg, f"{tag}_23_map")
  await tap("#layersBtn"); await shot(pg, f"{tag}_24_layers"); await tap("#layClose")
  await tap("#topJobs" if mob else "#brandJobs"); await shot(pg, f"{tag}_25_jobs")
  await tap("#jobsSet"); await shot(pg, f"{tag}_26_settings_from_jobs"); await tap("#profClose")
  print(tag, "errors", errs); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await tour(b, "phone", True); await tour(b, "desk", False); await b.close()
asyncio.run(main())
