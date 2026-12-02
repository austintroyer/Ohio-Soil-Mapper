import asyncio
from playwright.async_api import async_playwright
async def run(b, w, h, mobile):
  ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mobile, has_touch=mobile, accept_downloads=True,
        geolocation={"latitude":40.7954,"longitude":-81.9351,"accuracy":3}, permissions=["geolocation"])
  pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type=="error" and "Failed to load" not in m.text and "net::" not in m.text else None)
  import json as J
  async def svc(route):
    u = route.request.url; body = route.request.post_data or ""
    if "Township" in u: d = {"features":[{"attributes":{"twp_name":"WOOSTER"}}]}
    elif "County" in u: d = {"features":[{"attributes":{"name":"WAYNE"}}]}
    elif "objectIds" in body: d = {"features":[{"attributes":{"OBJECTID":7,"LocalParcelID":"64-00123.000","County":"WAYNE","SitusAddressAll":"9999 PARCEL RD"},"geometry":{"rings":[[[-9121003.6088263, 4982179.889542507], [-9120943.6088263, 4982179.889542507], [-9120943.6088263, 4982239.889542507], [-9121003.6088263, 4982239.889542507], [-9121003.6088263, 4982179.889542507]]]}}]}
    elif "esriGeometryPoint" in body: d = {"features":[{"attributes":{"OBJECTID":7,"LocalParcelID":"64-00123.000","County":"WAYNE","SitusAddressAll":"9999 PARCEL RD"}}]}
    else: return await route.abort()
    await route.fulfill(status=200, content_type="application/json", body=J.dumps(d))
  await pg.route("**/query*", svc); await pg.route("**/query", svc)
  await pg.goto("http://localhost:8765/"); await pg.evaluate("window.showSaveFilePicker = undefined"); await pg.wait_for_timeout(800)
  await pg.click("#jobBtn"); await pg.wait_for_selector("#jobDlg:not([hidden])")
  await pg.fill('[data-j="address"]', "123 Test Rd"); await pg.fill('[data-j="address2"]', "Wooster OH 44691"); await pg.fill('[data-j="client"]', "Test Applicant")
  await pg.check("#jobSame"); await pg.fill('[data-j="appPhone"]', "330-555-0199"); await pg.click("#jobDone")
  print("job", await pg.evaluate("JSON.stringify({a:__osm.meta.address,c:__osm.meta.client,aa:__osm.meta.appAddr,p:__osm.meta.appPhone})"))
  await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])", timeout=8000); await pg.click("#logMode"); await pg.wait_for_timeout(100)
  print("log title", await pg.inner_text("#logT"), "| gps", await pg.evaluate("JSON.stringify(__osm.items[0].gps)"))
  await pg.wait_for_timeout(1500)
  print("auto", await pg.evaluate("JSON.stringify({county:__osm.meta.county,twp:__osm.meta.township,parcel:__osm.meta.parcel,addr:__osm.meta.address,auto:__osm.meta._auto,date:__osm.items[0].field.date,slope:__osm.items[0].field.slope})"))
  print("visible inputs before horizons:", await pg.evaluate("[...document.querySelectorAll('#logBody input')].filter(e=>e.offsetParent).map(e=>e.id||e.dataset.m||e.dataset.f||e.dataset.z||e.dataset.l)"))
  for q in ["Ap 0-9 sil grade 2", "Bt1 9-18 sicl 30 firm 10YR 5/4 depletions 10YR 6/2", "Bx 18 to 40 sil 25 10 2 co pr fi", "C to 52 l massive auger refusal"]:
    await pg.fill("#hzQuick", q); await pg.wait_for_timeout(50)
    if q.startswith("Bt1"): print("preview:", await pg.inner_text("#qPrev"))
    await pg.press("#hzQuick", "Enter"); await pg.wait_for_timeout(80)
  print("table rows:", await pg.evaluate("document.querySelectorAll('.hzt tbody tr').length"))
  print("stored:", await pg.evaluate("__osm.items[0].field.hz.map(z=>z.hz+' '+z.top+'-'+z.bot+' '+z.tex+' '+z.clay+' g'+z.grade+' '+z.size+' '+z.type+' '+z.cons+' sug='+(z.sug||[]).join(','))"))
  await pg.select_option('.hzt tr[data-i="0"] select[data-r=preset]', 'sil|1'); await pg.wait_for_timeout(100)
  print("Ap after picking SIL grade 1:", await pg.evaluate("(()=>{const z=__osm.items[0].field.hz[0];return [z.tex,z.grade,z.clay,z.size,z.type,z.cons].join(' ')})()"))
  lims = await pg.evaluate("[...document.querySelectorAll('.lim2')].map(e=>e.dataset.k+'='+(e.classList.contains('on')?e.querySelector('[data-l=v]').value:e.querySelector('.nf').textContent))")
  print("limits", lims)
  await pg.fill('[data-f="remarks"]', "Remarks test: seasonal wetness from 9 in.")
  print("warn", await pg.inner_text(".warn") if await pg.query_selector(".warn") else None)
  await pg.screenshot(path=f"/home/claude/shots/log_{w}.png", full_page=False)
  await pg.evaluate("document.getElementById('logBody').scrollTop = 99999"); await pg.wait_for_timeout(100)
  await pg.screenshot(path=f"/home/claude/shots/log_{w}_end.png")
  await pg.click("#logProfile"); await pg.wait_for_selector("#profDlg:not([hidden])")
  for k,v in [("company","Test Soil Co"),("name","Pat Evaluator"),("addr1","1 Main St"),("addr2","Wooster OH 44691"),("phone","330-555-0100"),("cert","12345")]: await pg.fill(f'[data-p="{k}"]', v)
  await pg.click('label:has(input[name=pfNF][value=depth])'); await pg.click("#profClose")
  print("saved profile:", await pg.evaluate("localStorage.getItem('osm1-evaluator')"))
  print("awt after profile", await pg.evaluate("document.querySelector('.lim2[data-k=awt] .nf') && document.querySelector('.lim2[data-k=awt] .nf').textContent"))
  async with pg.expect_download(timeout=20000) as d: await pg.click("#logPdf")
  dl = await d.value; await dl.save_as(f"/home/claude/shots/form_{w}.pdf"); print("pdf", dl.suggested_filename)
  await pg.click("#logClose"); await pg.wait_for_timeout(300)
  print("props summary", await pg.inner_text("#props") if not await pg.is_hidden("#props") else "hidden")
  await pg.reload(); await pg.wait_for_timeout(800); print("after reload horizons", await pg.evaluate("__osm.items[0] && __osm.items[0].field.hz.length"))
  print("errors", errs[:6]); await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b,390,844,True); await run(b,1400,900,False); await b.close()
asyncio.run(main())
