# Office layout on computers: Job info · Map · Review (no Evaluate); new job ends on the Map; clicking a test hole docks its
# soil log beside the map (editable, nothing covered); Settings can switch the layout; phones keep the field layout.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
TABS = "[...document.querySelectorAll('#oTop .otabs button, #modeBar button')].filter(b=>b.offsetParent).sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(b=>b.textContent)"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1400, "height": 900}); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(700)
    check(await pg.evaluate("document.body.classList.contains('office')"), "a computer gets the office layout automatically")
    await pg.click("#jobsNew"); await pg.fill("#jnIn", "Office Job"); await pg.click("#jnGo"); await pg.wait_for_timeout(400)
    tabs = await pg.evaluate(TABS); print("  tabs:", tabs)
    check(tabs == ["Job info", "Create Map", "Review"], "tabs are Job info · Create Map · Review (no Evaluate)")
    check(await pg.is_hidden("#jobDone") and not await pg.is_hidden("#ppBar") and await pg.is_hidden("#ppSel"), "new job: Job info has no bottom buttons; the parcel note (double-click) is up")
    await pg.click('#oTop [data-mode="map"]'); await pg.wait_for_timeout(300)
    await pg.click("#oJob"); await pg.wait_for_selector("#jnDlg:not([hidden])")
    check(await pg.inner_text("#jnT") == "Rename job" and await pg.input_value("#jnIn") == "Office Job", "clicking the job name in the top bar renames the job")
    await pg.fill("#jnIn", "Office Job 2"); await pg.click("#jnGo"); await pg.wait_for_timeout(400)
    check(await pg.evaluate("__osm.meta.name") == "Office Job 2" and await pg.inner_text("#oJob") == "Office Job 2" and await pg.evaluate("document.body.dataset.mode") == "map", "…saved, shown in the top bar, still on the same job")
    check(await pg.evaluate("!!document.querySelector('#fileMenu [data-act=\"rename\"]')"), "⋯ menu has Rename job")
    check(await pg.evaluate("document.body.dataset.mode") == "map", "…and lands on the Map")
    await pg.evaluate("""(()=>{const c=__osm.toMerc(-81.9, 40.8);__osm.view={cx:c[0],cy:c[1],z:18};const b=__osm.snap();const it=__osm.addPin(c,'TH 1','hole');
      const row=(hz,t,bo,tex,cl)=>({hz,top:t,bot:bo,matrix:'10YR 4/3',conc:'',depl:'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
      it.field={hz:[row('Ap','0','9','sil','20'),row('Bt','9','36','sicl','32')],lim:{pswt:{v:'24',set:true}},sug:[]};__osm.commit(b);
      const it2=__osm.addPin(__osm.toMerc(-81.8996, 40.8),'TH 2','hole');__osm.commit(__osm.snap());})()""")
    await pg.wait_for_timeout(400)
    rows = await pg.evaluate("[...document.querySelectorAll('#ilist .irow .t')].map(e=>e.innerText.replace(/\\n/g,' | '))"); print("  list:", rows)
    check(any("2 horizons to 36" in r and "PSWT 24" in r for r in rows) and any("No soil log yet" in r for r in rows), "the list shows each hole's soil summary")
    await pg.click("#ilist .irow"); await pg.wait_for_timeout(600)
    check(await pg.evaluate(topmost("#fdT")) and await pg.inner_text("#fdT") == "TH 1", "clicking a test hole docks its soil log beside the map")
    fit = await pg.evaluate("(()=>{const v=document.getElementById('finView').getBoundingClientRect(),g=document.querySelector('.fpg').getBoundingClientRect();return [Math.round(v.left),Math.round(v.width),Math.round(g.width),document.querySelectorAll('.fpg').length]})()"); print("  dock left/width, page width, pages:", fit)
    check(fit[2] <= fit[1] and fit[3] == 1, "the log page fits the dock, one hole only")
    for sel in ["#layersBtn", "#oJob", "#oAll", "#fdT", "#fdRev", "#fdX"]: check(await pg.evaluate(topmost(sel)), f"not covered: {sel}")
    await pg.screenshot(path=SH+"office_dock.png")
    n = await pg.evaluate("(()=>{const b=[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label').includes('row 1 · Consistence'));return b.dataset.n})()")
    await pg.click(f'.ff[data-n="{n}"]'); await pg.wait_for_timeout(250)
    check(await pg.evaluate(topmost('#pickPop button[data-v="fi"]')), "the cell's dropdown opens in the dock and is visible")   # Review cells with choices are dropdowns (v156)
    await pg.click('#pickPop button[data-v="fi"]'); await pg.wait_for_timeout(300)
    check(await pg.evaluate("__osm.items.find(i=>i.label==='TH 1').field.hz[0].cons") == "fi", "editing in the dock saves to the hole")
    await pg.screenshot(path=SH+"office_dock_edit.png")
    await pg.evaluate("document.querySelectorAll('#ilist .irow')[1].click()"); await pg.wait_for_timeout(500)
    check(await pg.inner_text("#fdT") == "TH 2" and "No soil log yet" in await pg.inner_text("#fdS"), "clicking another hole switches the dock")
    await pg.click("#fdSty"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("!document.getElementById('props').hidden && document.getElementById('finView').hidden") and await pg.evaluate(topmost("#props [data-act=\"log\"]")), "Pin style swaps the log for the style panel (fully visible)")
    await pg.click('#props [data-act="log"]'); await pg.wait_for_timeout(400)
    check(await pg.evaluate(topmost("#fdT")) and await pg.evaluate("document.getElementById('props').offsetParent===null"), "the style panel's soil log Open docks the log again")
    await pg.click("#fdX"); await pg.wait_for_timeout(300)
    check(await pg.evaluate("document.getElementById('finView').hidden"), "× closes the dock")
    await pg.evaluate("document.querySelector('#layersBtn').click()"); await pg.check("#L_thsum"); await pg.click("#layClose"); await pg.wait_for_timeout(300)
    await pg.screenshot(path=SH+"office_summary_labels.png")
    await pg.click('#oTop [data-mode="finalize"]'); await pg.wait_for_timeout(500)
    check(await pg.evaluate("document.querySelectorAll('.fpg').length") == 2 and not await pg.evaluate("document.getElementById('finView').classList.contains('dock')"), "Review shows every hole full width")
    # switch layout in Settings
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"settings\"]').click()"); await pg.wait_for_selector("#profDlg:not([hidden])")
    await pg.evaluate("document.querySelector('input[name=layout][value=field]').click()"); await pg.wait_for_timeout(300)
    check(await pg.evaluate(TABS) == ["1Job info", "2Evaluate", "3Create Map", "4Review"], "Settings → Field brings Evaluate back on this computer")
    await pg.evaluate("document.querySelector('input[name=layout][value=auto]').click()"); await pg.wait_for_timeout(200); await pg.click("#profClose")
    print("  errors", errs); 
    if errs: fails.append("errors")
    # phone: field layout
    ph = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True); q = await ph.new_page()
    await q.goto(U); await q.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1')"); await q.reload(); await q.wait_for_timeout(600)
    t = await q.evaluate("[...document.querySelectorAll('#topBar button[data-mode]')].filter(b=>b.offsetParent).map(b=>b.textContent)")
    check(not await q.evaluate("document.body.classList.contains('office')") and t == ["1Job info", "2Evaluate", "3Create Map", "4Review"], "phones keep the field layout with Evaluate")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
