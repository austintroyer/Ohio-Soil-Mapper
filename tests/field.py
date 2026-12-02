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
  await pg.click("#gpsHole"); await pg.wait_for_selector("#logDlg:not([hidden])", timeout=8000)
  print("log title", await pg.inner_text("#logT"), "| gps", await pg.evaluate("JSON.stringify(__osm.items[0].gps)"))
  await pg.wait_for_timeout(1500)
  print("auto", await pg.evaluate("JSON.stringify({county:__osm.meta.county,twp:__osm.meta.township,parcel:__osm.meta.parcel,addr:__osm.meta.address,auto:__osm.meta._auto,date:__osm.items[0].field.date,slope:__osm.items[0].field.slope})"))
  print("sug inputs", await pg.evaluate("[...document.querySelectorAll('#logBody [data-m].sug')].map(e=>e.dataset.m+'='+e.value)"))
  await pg.fill('[data-f="landuse"]', "hay field")
  await pg.click('button[data-a="county"]'); await pg.wait_for_timeout(200)
  n = await pg.evaluate("__osm.items[0].field.hz.length"); print("horizons from county profile", n, await pg.evaluate("__osm.items[0].field.hz.map(z=>z.hz+' '+z.top+'-'+z.bot+' '+z.tex+' '+z.clay).join(' | ')"))
  # confirm colours on horizon 1 & 3, depletion on horizon 3
  await pg.click('.hcard[data-i="0"] [data-chip="matrix"] button >> nth=0')
  await pg.click('.hcard[data-i="2"] [data-chip="matrix"] button >> nth=1')
  await pg.click('.hcard[data-i="2"] [data-chip="depl"] button >> nth=0')
  await pg.click('.hcard[data-i="2"] [data-chip="conc"] button >> nth=0')
  lims = await pg.evaluate("[...document.querySelectorAll('.lim')].map(e=>e.dataset.k+'='+e.querySelector('[data-l=v]').value+' '+e.querySelector('[data-l=note]').value)")
  print("limits", lims)
  await pg.click('button[data-a="addhz"]'); await pg.wait_for_timeout(200)
  print("added", await pg.evaluate("(()=>{const z=__osm.items[0].field.hz.at(-1); return z.hz+' '+z.top+'-'+z.bot+' '+z.tex+' '+z.clay+' '+z.grade+' '+z.size+' '+z.type+' '+z.cons})()"))
  await pg.click('.hcard[data-i="4"] [data-chip="tex"] button[data-v="sl"]'); print("clay after sl", await pg.evaluate("__osm.items[0].field.hz[4].clay"))
  await pg.fill('.hcard[data-i="4"] [data-z="clay"]', "35"); await pg.wait_for_timeout(100)
  print("warn", await pg.inner_text(".warn") if await pg.query_selector(".warn") else None)
  await pg.screenshot(path=f"/home/claude/shots/log_{w}.png", full_page=False)
  await pg.evaluate("document.getElementById('logBody').scrollTop = 99999"); await pg.wait_for_timeout(100)
  await pg.screenshot(path=f"/home/claude/shots/log_{w}_end.png")
  await pg.fill('[data-f="remarks"]', "Remarks test: seasonal wetness from 19 in. Drainage swale 60 ft east of TH 1; keep the system upslope and away from the swale.")
  if w > 1000:
    for _ in range(3): await pg.click('button[data-a="addhz"]'); await pg.wait_for_timeout(100)
  await pg.click("#logProfile"); await pg.wait_for_selector("#profDlg:not([hidden])")
  for k,v in [("company","Test Soil Co"),("name","Pat Evaluator"),("addr1","1 Main St"),("addr2","Wooster OH 44691"),("phone","330-555-0100"),("cert","12345")]: await pg.fill(f'[data-p="{k}"]', v)
  await pg.click('label:has(input[name=pfNF][value=bottom])'); await pg.click("#profClose")
  print("awt after profile", await pg.evaluate("document.querySelector('.lim[data-k=awt] [data-l=v]').value"))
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
