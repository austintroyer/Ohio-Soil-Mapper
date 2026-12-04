# Office prep checklist, site visit (calendar file, directions, Jobs page visit tags / Upcoming visits / Today line), save for offline,
# designer exports (DXF + CSV), and the soil-log checks in the sign check. Map services are faked (no internet in tests).
import asyncio, datetime, base64
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; SH = "/home/claude/shots/"; fails = []
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, accept_downloads=True)
    await ctx.route("https://maps.ohio.gov/**/tile/**", lambda r: r.fulfill(body=PNG, content_type="image/png", headers={"access-control-allow-origin": "*"}))
    await ctx.route("https://www.google.com/maps/**", lambda r: r.fulfill(body="maps", content_type="text/html"))
    pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(700)
    await pg.evaluate("""(()=>{const c=__osm.toMerc(-81.95, 40.79);__osm.view={cx:c[0],cy:c[1],z:18};const b=__osm.snap();const it=__osm.addPin(c,'TH 1','hole');
      const row=(hz,t,bo,tex,cl,depl)=>({hz,top:t,bot:bo,matrix:'10YR 5/4',conc:'',depl:depl||'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
      it.field={date:'12/3/26',hz:[row('Ap','0','8','sil','45'),row('Bt','10','30','sicl','32','10YR 6/2')],lim:{},sug:[]};
      Object.assign(__osm.meta,{name:'Prep Job',client:'Sam Example',appPhone:'330-555-0101',address:'9 Example Pike',address2:'Sampleton, OH 44000',parcel:'12-345',county:'Wayne',township:'Test',jobId:'prepjob'});__osm.commit(b);})()""")
    await pg.wait_for_timeout(600)
    await pg.tap('#topBar [data-mode="job"]'); await pg.wait_for_selector("#jobDlg:not([hidden])"); await pg.wait_for_timeout(200)
    check(not await pg.evaluate("!!document.querySelector('.prep')"), "no prep checklist on Job info (user)")
    await pg.screenshot(path=SH+"prep_phone.png")
    tm = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
    check(not await pg.evaluate("!!document.querySelector('#jobBody [data-j=\"visitDate\"], #jobBody [data-prep], #jobBody [data-j=\"name\"], #jobBody [data-j=\"note\"]')"), "Job info is the user's layout: no job name, site visit or notes boxes")
    await pg.evaluate(f"__osm.meta.visitDate='{datetime.date.today().isoformat()}'; __osm.meta.visitTime='09:30'; __osm.commit(__osm.snap())"); await pg.wait_for_timeout(300)   # an old job with a visit date
    await pg.tap("#jobDone"); await pg.wait_for_timeout(500)
    await pg.tap("#topJobs"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(200)
    card = await pg.inner_text(".jobcard"); print("  card:", card.replace("\n", " | "))
    check("Visit" not in card and not await pg.evaluate("!!document.querySelector('.jtoday, #jobsFilt [data-f=\"visits\"]')"), "site visits removed: nothing on the card, no Today line, no Visits filter (user, 2026-12-04)")
    chips = await pg.evaluate("[...document.querySelectorAll('#jobsFilt button[data-f]')].map(b=>b.dataset.f)")
    check(chips == ["all", "prog", "done"], f"filters: All, In progress, Completed ({chips})")
    check(await pg.evaluate("(()=>{const r=document.getElementById('jobsFilt').getBoundingClientRect(),l=[...document.querySelectorAll('#jobsFilt button')].pop().getBoundingClientRect(),f=document.querySelector('#jobsFilt button').getBoundingClientRect();return l.right<=r.right+1&&f.left>=r.left-1})()"), "filter chips fit on the phone")
    await pg.screenshot(path=SH+"jobs_filters_phone.png")
    await pg.evaluate("[...document.querySelectorAll('.jobcard')][0].click()"); await pg.wait_for_timeout(400)
    # save for offline (map services faked)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"offline\"]').click()"); await pg.wait_for_selector("#offDlg:not([hidden])")
    check(await pg.evaluate(topmost("#offX")), "offline progress screen visible")
    await pg.wait_for_function("document.getElementById('offX').textContent==='Done'", timeout=120000)
    n = await pg.evaluate("caches.open('osm-offline-tiles').then(c=>c.keys()).then(k=>k.length)"); print("  ", await pg.inner_text("#offMsg"), "| tiles kept:", n)
    check(100 < n < 400 and "couldn't" not in await pg.inner_text("#offMsg") and await pg.evaluate("!!__osm.meta.offlineAt"), "all the site's aerial tiles kept for offline and the job marked")
    await pg.tap("#offX"); await pg.wait_for_selector("#jobDlg:not([hidden])")
    await pg.tap("#jobDone"); await pg.wait_for_timeout(300)
    # Export for the designer and Open/Save map file are gone (user, 2026-12-04)
    acts = await pg.evaluate("[...document.querySelectorAll('#fileMenu [data-act]')].map(b=>b.dataset.act)")
    check(not any(a in acts for a in ("export", "open", "save")) and not await pg.evaluate("!!document.getElementById('expDlg') || !!document.getElementById('openFile')"), "no Export for the designer, no Open/Save map file")
    # checks in Sign & finalize
    await pg.tap('#topBar [data-mode="finalize"]'); await pg.wait_for_timeout(300); await pg.tap("#signFab"); await pg.wait_for_selector("#signDlg:not([hidden])"); await pg.wait_for_timeout(400)
    w = await pg.evaluate("[...document.querySelectorAll('.sglist:not(.blk) .sgl')].map(e=>e.textContent)"); print("  warnings:", w)
    check(any("45% clay" in s for s in w) and any("starts at 10" in s for s in w) and any("Depletions start at 10" in s for s in w), "sign check catches clay vs texture, a depth gap, and depletions with no water table")
    await pg.screenshot(path=SH+"sign_checks_phone.png")
    print("errors:", errs)
    if errs: fails.append("page errors")
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
