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
    await pg.evaluate(f"__osm.meta.visitDate='{tm}'; __osm.meta.visitTime='09:30'; __osm.commit(__osm.snap())"); await pg.wait_for_timeout(300)   # visits already on a job still show on the Jobs page
    await pg.tap("#jobDone"); await pg.wait_for_timeout(500)
    await pg.tap("#topJobs"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(200)
    card = await pg.inner_text(".jobcard"); print("  card:", card.replace("\n", " | "))
    check("Visit Tomorrow 9:30" in card, "job card shows the visit")
    await pg.tap('#jobsFilt [data-f="visits"]'); await pg.wait_for_timeout(100)
    check(await pg.evaluate("document.querySelectorAll('.jobcard').length") == 1, "Upcoming visits lists it")
    await pg.evaluate("[...document.querySelectorAll('.jobcard')][0].click()"); await pg.wait_for_timeout(400)
    await pg.evaluate(f"__osm.meta.visitDate='{datetime.date.today().isoformat()}'; __osm.commit(__osm.snap())"); await pg.wait_for_timeout(600)
    await pg.tap("#topJobs"); await pg.wait_for_timeout(300)
    check(await pg.evaluate(topmost(".jtoday")) and "Prep Job" in await pg.inner_text(".jtoday"), "a Today line on the Jobs page for today's visit")
    check(await pg.evaluate("document.querySelectorAll('.jobcard').length") == 1, "today's visit still listed under Visits")
    check(await pg.evaluate("(()=>{const r=document.getElementById('jobsFilt').getBoundingClientRect(),l=[...document.querySelectorAll('#jobsFilt button')].pop().getBoundingClientRect(),f=document.querySelector('#jobsFilt button').getBoundingClientRect();return l.right<=r.right+1&&f.left>=r.left-1})()"), "all four filter chips fit across the phone")
    await pg.screenshot(path=SH+"jobs_today_phone.png")
    await pg.tap('#jobsFilt [data-f="all"]'); await pg.evaluate("[...document.querySelectorAll('.jobcard')][0].click()"); await pg.wait_for_timeout(400)
    # save for offline (map services faked)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"offline\"]').click()"); await pg.wait_for_selector("#offDlg:not([hidden])")
    check(await pg.evaluate(topmost("#offX")), "offline progress screen visible")
    await pg.wait_for_function("document.getElementById('offX').textContent==='Done'", timeout=120000)
    n = await pg.evaluate("caches.open('osm-offline-tiles').then(c=>c.keys()).then(k=>k.length)"); print("  ", await pg.inner_text("#offMsg"), "| tiles kept:", n)
    check(100 < n < 400 and "couldn't" not in await pg.inner_text("#offMsg") and await pg.evaluate("!!__osm.meta.offlineAt"), "all the site's aerial tiles kept for offline and the job marked")
    await pg.tap("#offX"); await pg.wait_for_selector("#jobDlg:not([hidden])")
    await pg.tap("#jobDone"); await pg.wait_for_timeout(300)
    # exports
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"export\"]').click()"); await pg.wait_for_selector("#expDlg:not([hidden])")
    print("  zone:", await pg.inner_text("#expZone"))
    async with pg.expect_download() as d: await pg.tap('[data-exp="dxf"]')
    dl = await d.value; dxf = open(await dl.path(), newline="").read(); print("  dxf:", dl.suggested_filename, len(dxf), "bytes |", await pg.inner_text("#expMsg"))
    check("AC1009" in dxf and "TEST-HOLES" in dxf and "\r\nTH 1\r\n" in dxf and dxf.strip().endswith("EOF"), "DXF has the test hole on its layer")
    x = [l for l in dxf.split("\r\n")]; i = x.index("POINT"); ex, ny = float(x[i+4]), float(x[i+6]); print("  TH 1 at", ex, ny)
    check(2.0e6 < ex < 2.4e6 and 2.5e5 < ny < 4.5e5, "test hole in Ohio North State Plane feet (plausible numbers)")
    async with pg.expect_download() as d: await pg.tap('[data-exp="csv"]')
    csv = open(await (await d.value).path()).read(); print("  csv:", csv.splitlines()[:2])
    check(csv.startswith("Name,Code,Longitude,Latitude") and "TH 1,TH,-81.95" in csv, "CSV lists the test hole with longitude/latitude")
    await pg.screenshot(path=SH+"export_phone.png"); await pg.tap('[data-exp="x"]')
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
